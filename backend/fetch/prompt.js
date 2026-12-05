import { data, UNTRUSTED_RULE } from '../contracts/prompt.js';
import { RLM } from '../config/models.js';

const KEEP = `Return the operating and troubleshooting text as close to verbatim as you can: button names, menu paths, error codes, step lists.
Leave out marketing, legal text and spec tables. At most ${RLM.guideChars} characters.
found: true only if you actually read a source for this exact model. Otherwise found: false, source_url "" and guide_text "".`;

export const SYSTEM = {
  manual: `${UNTRUSTED_RULE}
Find the official user manual or official support pages for the device named in the data.
Use search, then read the PDF or page with URL context. Only the maker's own site or manual counts.
${KEEP}`,
  videos: `${UNTRUSTED_RULE}
Find up to 3 public YouTube walkthrough videos for the exact device named in the data: setup, use or troubleshooting.
urls: full https://www.youtube.com/watch?v=... links, best first. found: false if there is none for this exact model.`,
  video: `${UNTRUSTED_RULE}
Watch the video. Write a timestamped, button-by-button transcript of how the device in the data is used and fixed.
source_url: the video URL.
${KEEP}`,
  web: `${UNTRUSTED_RULE}
Find how-to articles, blog posts or forum answers for the exact device named in the data.
Use search, then read them with URL context. Merge the useful steps.
${KEEP}`,
};

export const deviceText = ({ device_id, make, model }) => data('device', { device_id, make, model });

export const parts = (device) => [{ text: deviceText(device) }];
export const videoParts = (device, url) => [{ video: url }, { text: deviceText(device) }];
