import { faceTask, keyList } from '../diagram/index.js';
// What the rescue root model sees: the step that failed, what the photo shows instead, and what the person said.
export const task = (s, { sees, user_text }) => ({
  device: `${s.make} ${s.model}`.trim(),
  goal: s.goal,
  rescue: 'The last step did not work. Read wider parts of the guide (troubleshooting, error codes, prerequisites) to find the root cause, then give ONE corrective step that fixes it.',
  failed_step: s.step && { instruction: s.step.instruction_text, expected_result: s.step.expected_result },
  photo_shows_instead: sees || 'see the photo',
  person_said: user_text || '(nothing)',
  steps_already_done: s.history.map((h) => h.instruction_text),
  buttons_on_picture: keyList(s.diagram),
  ...faceTask(s.diagram, s.step?.view),
});
