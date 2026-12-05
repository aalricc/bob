// THE one config file: every model id, level, limit and cap lives here and nowhere else.
import { BobError } from '../contracts/errors.js';

export const MODELS = {
  hydrogen: 'gemini-4-hydrogen',
  neon: 'gemini-4-neon',
};

// route: [modelKey, level]
export const ROUTES = {
  spot: ['hydrogen', 'low'],
  fetch: ['neon', 'low'], // search + url_context
  'fetch.video': ['neon', 'low'], // YouTube tier
  slice: ['hydrogen', 'medium'], // RLM root, stages 4+5
  'rlm.sub': ['hydrogen', 'low'], // llm_query() sub-calls from the REPL
  verify: ['hydrogen', 'medium'],
  rescue: ['neon', 'high'], // RLM root, stage 7
  // Speech to text for the mic. A plain call, not Gemini Live: BoB is tap-to-ask (one short question per tap, no stream),
  // and this takes the browser's audio/webm recording as-is. Low thinking: transcription needs none.
  listen: ['hydrogen', 'low'],
  // Finds every button on BoB's drawn picture of the device (backend/diagram), so a step can circle it there.
  keys: ['hydrogen', 'medium'],
};

// The guide picture: once a device is named, Nano Banana draws a clean front view of that model from the photo
// (aistudio.google.com/docs/image-generation, read 2026-12-05). Drawn once per device and saved next to its guide.
export const DIAGRAM = {
  model: 'gemini-nano-banana-2.1',
  aspect_ratio: '3:4',
  image_size: '1K', // uppercase K: the API refuses '1k'
  ms: 120000,
};

// Text to speech. gemini-3.8-flash-tts over flash-lite-tts: the instruction is the one thing the user hears with
// busy hands, so clarity beats the small saving. Kore is a firm, clear voice; style is steered to calm and slow.
export const VOICE = {
  ttsModel: 'gemini-3.8-flash-tts',
  voice: 'Kore', // fallback if the designed voice below cannot be made
  style: 'calm, clear and patient, speaking slowly', // delivery only: Google's docs say accents do not belong in style
  // A Singaporean accent: TTS has no en-SG setting, so BoB designs a voice once (POST /v1beta/voices), saves its id in
  // GUIDES_DIR, and reuses it. Set design to null to use `voice` only.
  design: {
    display_name: 'BoB Singapore',
    language_code: 'en-SG',
    prompt: 'A friendly, patient Singaporean helper in their early 30s with a natural Singapore English accent, warm and clear, like a helpful neighbour explaining something step by step.',
  },
  voicesUrl: 'https://generativelanguage.googleapis.com/v1beta/voices',
};

export const API = {
  url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  revision: '2026-05-20', // sent as the Api-Revision header; '' sends none
  searchTools: ['google_search', 'url_context'],
  // Schema keywords the API refuses are stripped before sending; BoB still checks them itself.
  dropSchemaKeywords: [],
  video: true, // false turns off guide tier 2 (YouTube) if `npm run check` says video input is refused
};

// How long one call may take before the proxy gives up and tries once more. Doubled for a search call.
export const CALL_LIMIT_MS = { low: 30000, medium: 45000, high: 90000 };
// Per-route override: one manual extraction is slow, and it runs once per device.
export const ROUTE_LIMIT_MS = { fetch: 120000, 'fetch.video': 120000, keys: 120000 }; // keys: up to 90 boxes, in the background
// An unseen device: wait this long for its guide, then answer step 1 from the photo while the search finishes and saves.
export const GUIDE_WAIT_MS = 10000;
// The limit is multiplied by this, by provider name. Tests use a tiny factor so a cut-off call is quick.
export const LIMIT_FACTOR = { gemini: 1, fixture: 0.01 };

// Gemini 4 Live (aistudio.google.com/docs/live-api, read 2026-12-05): the voice and conversation layer. It talks in the user's own language and calls
// BoB's tools for each step, so the grounded manual + RLM pipeline still decides what to point at. MINIMAL thinking keeps
// replies fast and is the only level where tool scheduling works. The phone connects with a short-lived token, never the key.
export const LIVE = {
  model: 'gemini-4-live',
  voice: 'Kore',
  languageCode: 'en-SG', // Singapore English accent conditioning (Live docs); the person may still speak any language
  thinkingLevel: 'MINIMAL',
  silenceMs: 700, // how long a pause ends the user's turn (docs suggest 500-800)
  tokenMinutes: 30, // a token's whole life; one conversation per token
  wsUrl: 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained',
  tokenUrl: 'https://generativelanguage.googleapis.com/v1beta/auth_tokens',
};

// MIT RLM caps (backend/rlmenv).
export const RLM = {
  maxIters: { slice: 4, rescue: 6 },
  replMs: 3000,
  outputChars: 4000,
  maxSubCalls: 3,
  headings: 60,
  guideChars: 120000, // stage 3 cap on saved guide text
};

const LEVELS = {
  neon: ['low', 'medium', 'high', 'xhigh'],
  hydrogen: ['low', 'medium', 'high', 'xhigh'],
};

export function checkRoutes(routes) {
  for (const [route, [key, level]] of Object.entries(routes)) {
    if (!MODELS[key] || !LEVELS[key]?.includes(level)) {
      throw new BobError(
        'bad_request',
        `route "${route}" uses model "${key}" with level "${level}", which is not allowed. Fix it in backend/config/models.js.`,
        { component: 'config', stage: 1 },
      );
    }
  }
}

checkRoutes(ROUTES);
