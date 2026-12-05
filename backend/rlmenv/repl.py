# The RLM REPL: GUIDE_TEXT lives here, never in a prompt. Node sends code as JSON lines; we exec it and send back what it printed.
# shortcut: word ban + restricted builtins + no module objects + empty env is best-effort, not a real sandbox; run the REPL in its own locked-down container before BoB serves untrusted users at scale.
import sys, json, re, types
try:
    import resource
except ImportError:  # Windows has no resource module, so no memory cap there
    resource = None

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

# The re MODULE would hand the code a path to sys and os (re.enum.sys), so only its functions go in.
RE = types.SimpleNamespace(search=re.search, match=re.match, fullmatch=re.fullmatch, findall=re.findall, finditer=re.finditer,
                           sub=re.sub, split=re.split, compile=re.compile, escape=re.escape, I=re.I, IGNORECASE=re.I, M=re.M, MULTILINE=re.M)
# A memory cap, so a runaway string cannot take the whole server down with it. Works on Linux (Cloud Run); macOS refuses it.
try:
    resource and resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
except (ValueError, OSError):
    pass

SAFE = {'print': _print, 'len': len, 'range': range, 'enumerate': enumerate, 'min': min, 'max': max,
        'sorted': sorted, 'str': str, 'int': int, 'list': list, 'dict': dict, 'set': set,
        'True': True, 'False': False, 'None': None}
env = {'__builtins__': SAFE, 'GUIDE_TEXT': GUIDE_TEXT, 're': RE, 'llm_query': llm_query, **SAFE}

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
