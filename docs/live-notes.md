# Gemini 4 Live: notes for BoB (official docs, read 2026-12-05)

Sources: aistudio.google.com/docs/live-api (overview, capabilities, tools, session-management, thinking, ephemeral-tokens,
get-started-websocket), aistudio.google.com/docs/api/live, aistudio.google.com/docs/models/gemini-4-live.
The Live API is labelled **Preview**. Everything below must be proven with the real key (`npm run check`).

## Model
- `gemini-4-live` (stable, Dec 2026). Takes text, images, audio and video. Gives text or audio. 131k context. Configurable thinking: MINIMAL, LOW, MEDIUM or HIGH.
- Supports function calling and Google Search.
- No structured output, no URL context, no code execution. So it cannot run BoB's RLM or return a schema'd step itself.
- Over 2,000 preset voices. Proactive audio is always on.
- Multilingual: 70–99 languages; the two pages disagree. Singlish is not listed; it is English, and the model is expected to cope, but that is unproven.
- Price (paid tier):
  - audio in $0.005/min
  - video in $0.002/min
  - audio out $0.018/min
  - so about $0.025 per minute of talking with the camera on

## Connection (key never reaches the phone)
1. Server mints a token:
   - `POST https://generativelanguage.googleapis.com/v1beta/auth_tokens` with `x-goog-api-key`
   - body: `{"uses":1,"expireTime":"<now+30m>","newSessionExpireTime":"<now+1m>","bidiGenerateContentSetup":{...setup...}}`
   - The token is `name` in the reply.
2. Browser opens `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=TOKEN`.
   - The setup is locked by the token.
   - Unclear: the docs disagree on the Constrained vs plain path.

## Setup (wire JSON, camelCase)
```json
{"setup":{"model":"models/gemini-4-live",
 "generationConfig":{"responseModalities":["AUDIO"],"speechConfig":{"voiceConfig":{"prebuiltVoiceConfig":{"voiceName":"Kore"}}},
   "thinkingConfig":{"thinkingLevel":"MINIMAL"},"mediaResolution":"MEDIA_RESOLUTION_LOW"},
 "systemInstruction":{"parts":[{"text":"..."}]},
 "tools":[{"functionDeclarations":[{"name":"next_step","behavior":"NON_BLOCKING","parameters":{"type":"OBJECT","properties":{"question":{"type":"STRING"}}}}]}],
 "realtimeInputConfig":{"automaticActivityDetection":{"disabled":false,"silenceDurationMs":700}},
 "contextWindowCompression":{"slidingWindow":{}},"sessionResumption":{},
 "inputAudioTranscription":{},"outputAudioTranscription":{}}}
```
Leave `languageCode` unset so the model follows the user's language.

## Messages
**Browser → Gemini:**
- mic: `{"realtimeInput":{"audio":{"data":"<b64 16-bit PCM>","mimeType":"audio/pcm;rate=16000"}}}`
- camera: `{"realtimeInput":{"video":{"data":"<b64 JPEG>","mimeType":"image/jpeg"}}}`, at most 1 frame per second
- text: `{"realtimeInput":{"text":"..."}}`
- tool answer: `{"toolResponse":{"functionResponses":[{"id","name","response":{...}}]}}`

**Gemini → browser:**
- audio: `serverContent.modelTurn.parts[].inlineData` (24 kHz 16-bit PCM)
- transcripts: `serverContent.inputTranscription.text` / `outputTranscription.text`
- turn flags: `interrupted` (stop playback: barge-in), `turnComplete`
- tool calls: `toolCall.functionCalls[{id,name,args}]`; `toolCallCancellation.ids`
- session: `goAway.timeLeft`, `sessionResumptionUpdate.newHandle`

## Limits
- Audio + video sessions end after **2 min** without compression. Turn on `contextWindowCompression.slidingWindow`.
- A connection lasts about 10 min. Reconnect with `sessionResumption.handle`; a handle stays valid for 2 h.
- NON_BLOCKING tools let the model keep talking while BoB's pipeline works. Tool scheduling (INTERRUPT, WHEN_IDLE, SILENT) only works at MINIMAL thinking.

## Official browser sample (not yet read)
https://github.com/google-gemini/gemini-live-api-examples/tree/main/gemini-live-ephemeral-tokens-websocket
