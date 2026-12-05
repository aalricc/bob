# The RLM REPL: GUIDE_TEXT lives here, never in a prompt. Node sends code as JSON lines; we exec it and send back what it printed.
# shortcut: regex + restricted builtins is not a real sandbox; upgrade to a container or WASM Python if this ever leaves the demo laptop.
import sys, json, re

with open(sys.argv[1], encoding='utf-8') as f:
    GUIDE_TEXT = f.read()

out = []

def _print(*args, sep=' ', end='\n'):
    out.append(sep.join(str(a) for a in args) + end)

def llm_query(question, text=''):
    sys.stdout.write(json.dumps({'llm_query': {'question': str(question)[:500], 'text': str(text)[:8000]}}) + '\n')
    sys.stdout.flush()
    reply = json.loads(sys.stdin.readline() or '{}')
    return str(reply.get('answer', ''))

SAFE = {'print': _print, 'len': len, 'range': range, 'enumerate': enumerate, 'min': min, 'max': max,
        'sorted': sorted, 'str': str, 'int': int, 'list': list, 'dict': dict, 'set': set,
        'True': True, 'False': False, 'None': None}
env = {'__builtins__': SAFE, 'GUIDE_TEXT': GUIDE_TEXT, 're': re, 'llm_query': llm_query, **SAFE}

for line in sys.stdin:
    code = json.loads(line).get('code', '')
    out.clear()
    error = ''
    try:
        exec(code, env)
    except Exception as e:
        error = type(e).__name__ + ': ' + str(e)
    sys.stdout.write(json.dumps({'done': {'output': ''.join(out), 'error': error}}) + '\n')
    sys.stdout.flush()
