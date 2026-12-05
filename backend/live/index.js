// Gemini 4 Live setup: BoB's voice and conversation. The phone holds the session; when the person needs a step or has
// done one, Live calls a tool, the phone runs it through POST /api/bob (the manual + RLM pipeline), and Live says the
// result in the person's own language. Live never reads the guide or picks what to point at itself.
import { LIVE } from '../config/models.js';
import { UNTRUSTED_RULE } from '../contracts/prompt.js';

const SYSTEM = `${UNTRUSTED_RULE}
You are BoB, a calm, friendly helper who guides a person through using or fixing a home device they are pointing their phone camera at.
You sound like a friendly Singaporean: Singapore English, relaxed and warm. If the person speaks Singlish, you may answer with light Singlish ("can", "lah", "ok ah"); if they use another language (Mandarin, Malay, Tamil and others), answer in that language. Keep it short and plain, one idea at a time.
You do not know the steps yourself. Always get them from your tools:
- next_step: call it when the person wants to do something NEW with the device (a new task or question), or wants to start. Pass their goal in their words. It starts a fresh walkthrough, so do not call it for a question about the step they are on.
- done: call it when the person says they did the step (for example "ok", "done", "can already", "next").
- check_in: call it only when the person asks you to check or look at whether they did it right.
- didnt_work: call it when the person says it did not work, is stuck, is not sure, sees an error, is confused by the current step, or asks why. Pass what they said.
While a tool is working, you may say one short line like "Let me check the manual" and then wait.
When a tool answers, say its "instruction" in the person's language, in your own short words, without adding steps of your own.
A yellow circle and arrow on their screen show where to press, so you may say "the key I circled".
If a tool answers with "message", say that instead. If status is "stopped", say the message and do not help further with that.
Never tell anyone to open the device, touch mains wiring, or reset passwords or accounts.`;

const tool = (name, description, properties = {}) => ({
  name,
  description,
  behavior: 'NON_BLOCKING', // Live keeps talking while BoB's pipeline works
  parameters: { type: 'OBJECT', properties },
});

export const TOOLS = [
  tool('next_step', 'Start a new walkthrough for a new task or question: returns step 1 from the device manual, with a circle on the screen.', {
    question: { type: 'STRING', description: "The person's question or goal, in their words." },
  }),
  tool('done', 'The person says they did the step: go straight to the next step (no photo check).'),
  tool('check_in', 'The person asks you to check their work: take a new photo and compare it with what the step should show.'),
  tool('didnt_work', 'The person is not sure, is stuck, says it did not work or asks why: find the cause and give a fix.', {
    what_happened: { type: 'STRING', description: 'What the person said went wrong.' },
  }),
];

export function liveSetup(live = LIVE) {
  return {
    model: `models/${live.model}`,
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: live.voice } }, languageCode: live.languageCode },
      thinkingConfig: { thinkingLevel: live.thinkingLevel },
      mediaResolution: 'MEDIA_RESOLUTION_LOW',
    },
    systemInstruction: { parts: [{ text: SYSTEM }] },
    tools: [{ functionDeclarations: TOOLS }],
    realtimeInputConfig: { automaticActivityDetection: { disabled: false, silenceDurationMs: live.silenceMs } },
    contextWindowCompression: { slidingWindow: {} }, // audio + video sessions stop after 2 min without it
    sessionResumption: {},
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };
}
