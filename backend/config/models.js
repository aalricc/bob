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
};

// Text to speech. gemini-3.8-flash-tts over flash-lite-tts: the instruction is the one thing the user hears with
// busy hands, so clarity beats the small saving. Kore is a firm, clear voice; style is steered to calm and slow.
export const VOICE = { ttsModel: 'gemini-3.8-flash-tts', voice: 'Kore', style: 'calm, clear and patient, speaking slowly' };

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
export const ROUTE_LIMIT_MS = { fetch: 120000, 'fetch.video': 120000 };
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
