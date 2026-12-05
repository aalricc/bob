// Stages 4+5: slice the guide through the RLM REPL and return the next step.
import { RLM } from '../config/models.js';
import { runRlm } from '../rlmenv/index.js';
import { task } from './prompt.js';
import { STEP } from './schema.js';
import { STEP_KEYS } from '../contracts/common.js';

export async function run({ session, image, screen_state }, ctx) {
  const out = await runRlm(
    { route: 'slice', subRoute: 'rlm.sub', guideText: session.guide.text, fallback: session.guide.fallback, badge: session.guide.badge, image, task: task(session, screen_state), stepSchema: session.diagram ? STEP_KEYS : STEP, maxIters: RLM.maxIters.slice, stage: 4 },
    ctx,
  );
  return { ...out, step: { ...out.step, step_number: session.history.length + 1 } };
}
