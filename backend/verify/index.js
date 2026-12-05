// Stage 6: did the step work? Compares the check-in photo with the step's expected result.
import { parts, SYSTEM } from './prompt.js';
import { VERIFY } from './schema.js';

export async function run({ image, goal, step }, ctx) {
  const { data } = await ctx.callModel({ route: 'verify', system: SYSTEM, parts: parts({ image, goal, step }), schema: VERIFY }, { stage: 6 });
  return data;
}
