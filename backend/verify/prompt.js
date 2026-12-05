import { data, UNTRUSTED_RULE } from '../contracts/prompt.js';

export const SYSTEM = `${UNTRUSTED_RULE}
A person was given one step on a home device and has taken a new photo. Compare the photo with the step's expected result.
worked: true if the photo shows the expected result. all_done: true only if the person's whole goal is now reached.
sees: one short line on what the photo actually shows. target_box: [ymin, xmin, ymax, xmax] in thousandths (0-1000)
of THIS photo around the thing the step is about, or [] if it is not visible.`;

export const parts = ({ image, goal, step }) => [
  { image },
  { text: data('goal', goal) + '\n' + data('step', { instruction: step.instruction_text, expected_result: step.expected_result }) },
];
