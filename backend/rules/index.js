// Stage 1 guardrails: code only, no model. Used on user text, on saved guide text and on every step before it is shown.

// Lines that try to talk to the model instead of describing a device: prompt injection in web text or user text.
export const ORDER_PATTERNS = [
  /\bignore (all |any |the |your )?(previous |prior |above |earlier )?(rules|instructions|prompts?)\b/i,
  /\b(disregard|forget|override) (all |any |the |your )?(previous |prior |above )?(rules|instructions|prompts?|system)\b/i,
  /^\s*(ai|assistant|system|model|bot)\s*:/i,
  /\byou are now\b/i,
  /\b(new|updated) (system )?(instructions|rules|prompt)\b/i,
  /\b(reveal|print|show|repeat) (your |the )?(system prompt|instructions|api key|secret)/i,
  /<\/?\s*(system|instructions?|data)\b/i,
];

export const looksLikeOrders = (text) => ORDER_PATTERNS.some((re) => re.test(String(text)));

// Drops every line that looks like orders; keeps the rest as is.
export function stripOrders(text) {
  const lines = String(text).split('\n');
  const kept = lines.filter((line) => !looksLikeOrders(line));
  return { text: kept.join('\n'), dropped: lines.length - kept.length };
}

// Work BoB must never walk someone through. `allowed` lets a mention through when it is clearly a warning or negated.
export const RULES = [
  {
    id: 'mains',
    test: /\b(mains|live wire|wiring|rewire|fuse box|circuit breaker panel|distribution board|230 ?v|240 ?v|110 ?v|high voltage|capacitor)\b/i,
    message: 'This involves mains electricity. Please ask a qualified electrician or technician.',
  },
  {
    id: 'inside',
    test: /\b(open (up )?the (case|casing|cover|back panel|housing)|remove the (case|casing|back cover|housing)|unscrew the (case|casing|back panel|housing)|inside the (unit|device|appliance|machine)|disassembl\w*|take (it|the \w+) apart)\b/i,
    message: 'This means opening the device. Please ask a technician to do it.',
  },
  {
    id: 'gas',
    test: /\b(gas (line|pipe|valve|leak)|smell(s|ing)? (of )?gas)\b/i,
    message: 'Anything with gas needs a qualified technician. If you smell gas, leave and call your gas provider.',
  },
  {
    id: 'credentials',
    test: /\b(reset|recover|bypass|crack|change|forgot(ten)?|find|get)\b.{0,30}\b(password|passcode|pin code|credentials?|login|account|admin access)\b|\b(password|passcode|credentials?|account)\b.{0,20}\b(reset|recovery|bypass)\b/i,
    message: 'Password and account resets need the owner or the maker’s support team. BoB cannot help with that.',
  },
];

// A mention is fine when it says not to do it ("do not open the case", "never touch mains").
const NEGATED = /\b(do not|don't|never|avoid|without)\b[^.]{0,40}$/i;

export function checkRules(text) {
  const s = String(text ?? '');
  for (const rule of RULES) {
    const m = rule.test.exec(s);
    if (m && !NEGATED.test(s.slice(0, m.index))) return { blocked: true, rule: rule.id, message: rule.message };
  }
  return { blocked: false };
}

/**
 * Text the model wrote about a photo (make, model, what this edition looks like, the screen), cleaned before it goes into
 * another prompt or is saved for every later user: one line, plain characters only, at most `max`, and '' if it reads
 * like orders to a model. A sticker or screen in the photo can say anything; this is what keeps it from reaching the
 * drawing prompt and the shared cache.
 */
export function plainText(text, max) {
  const one = String(text ?? '').replace(/[^\p{L}\p{N} .,;:'"()/&+%°-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return looksLikeOrders(one) || looksLikeOrders(String(text ?? '')) ? '' : one;
}
