// Stage 2: photo → exact device id + what its screen shows.
import { ID_RE } from '../contracts/common.js';
import { parts, SYSTEM } from './prompt.js';
import { SPOT } from './schema.js';

export async function run({ image, user_text, knownIds }, ctx) {
  const { data } = await ctx.callModel({ route: 'spot', system: SYSTEM, parts: parts({ image, user_text, knownIds }), schema: SPOT }, { stage: 2 });
  // Untrusted model output: an id that could escape the cache folder counts as "not identified".
  return { ...data, identified: data.identified && ID_RE.test(data.device_id) };
}
