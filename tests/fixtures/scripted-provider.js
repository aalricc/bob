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
  return { name: 'fixture', send, calls, routes: () => calls.map((c) => c.route) };
}
