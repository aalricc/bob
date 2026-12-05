import { faceTask, keyList } from '../diagram/index.js';
// The RLM system prompt lives in rlmenv; this builds the task the root model sees.
export const task = (s, screen_state) => ({
  device: `${s.make} ${s.model}`.trim(),
  goal: s.goal,
  next_step_number: s.history.length + 1,
  steps_already_done: s.history.map((h) => h.instruction_text),
  screen_state: screen_state || s.screen_state || 'see the photo',
  ask: 'Give the single next step towards the goal.',
  buttons_on_picture: keyList(s.diagram),
  ...faceTask(s.diagram, s.history.at(-1)?.view),
});
