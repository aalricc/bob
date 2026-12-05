import { data, UNTRUSTED_RULE } from '../contracts/prompt.js';

export const SYSTEM = `${UNTRUSTED_RULE}
Look at the photo of a home device and name it exactly.
device_id: lowercase make and exact model joined by underscores, only a-z, 0-9 and _ (for example ti_84_plus_ce).
If the photo shows a device whose id is in known_ids, reuse that id exactly.
make and model: as printed on the device. screen_state: one short line on what any screen, lights or dial show now.
look: what tells this exact edition or revision apart from others with the same name, in one short line: body and key colours, the key layout, any edition or version text printed on it (for example "black body, purple and orange keys, red V.P.A.M. logo, no edition text"). Describe only what you can see.
identified: true only if you can read or clearly recognise the exact model; otherwise false.`;

export const parts = ({ image, user_text, knownIds }) => [
  { image },
  { text: data('known_ids', knownIds) + '\n' + data('user_question', user_text || '(none)') },
];
