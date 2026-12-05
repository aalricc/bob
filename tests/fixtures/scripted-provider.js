// Test-only provider: scripted replies per route, in order. A reply may be a value (sent as JSON),
// a function (request) => value, or an Error (thrown). Every request is recorded in `calls`.
export function createScripted(script) {
  const queues = Object.fromEntries(Object.entries(script).map(([route, replies]) => [route, [].concat(replies)]));
  const calls = [];
  async function send(request) {
    calls.push(request);
    const queue = queues[request.route];
    if (!queue?.length) throw new Error(`scripted provider: no reply left for route "${request.route}"`);
    let next = queue.length > 1 ? queue.shift() : queue[0]; // the last reply repeats
    if (typeof next === 'function') next = await next(request);
    if (next instanceof Error) throw next;
    return { text: typeof next === 'string' ? next : JSON.stringify(next), citations: [] };
  }
  // A tiny valid WAV header with no samples, so /api/speak can be tested without a key.
  const speak = async (text) => (calls.push({ route: 'speak', text }), { audio: Buffer.from('RIFF$\0\0\0WAVEfmt '), mime: 'audio/wav' });
  const liveToken = async (setup) => (calls.push({ route: 'live-token', setup }), 'auth_tokens/fixture-token');
  // Only when the script has `draw` (base64 picture): BoB then draws its device picture in the background.
  const draw = 'draw' in script ? async (req) => (calls.push({ route: 'draw', ...req }), typeof script.draw === 'function' ? script.draw(req) : script.draw) : undefined;
  return { name: 'fixture', send, speak, draw, liveToken, calls, routes: () => calls.map((c) => c.route) };
}
