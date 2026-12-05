// Stage 7: find the root cause through the same RLM engine (Neon, high) and inject a corrective step.
import { RLM } from '../config/models.js';
import { STEP, STEP_KEYS } from '../contracts/common.js';
import { runRlm } from '../rlmenv/index.js';
import { task } from './prompt.js';

export async function run({ session, image, sees, user_text }, ctx) {
  const out = await runRlm(
    { route: 'rescue', subRoute: 'rlm.sub', guideText: session.guide.text, fallback: session.guide.fallback, badge: session.guide.badge, image, task: task(session, { sees, user_text }), stepSchema: session.diagram ? STEP_KEYS : STEP, maxIters: RLM.maxIters.rescue, stage: 7 },
    ctx,
  );
  return { ...out, step: { ...out.step, step_number: session.step?.number ?? session.history.length + 1 } };
}
