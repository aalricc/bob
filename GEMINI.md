# BoB: rules for AI coding agents (Antigravity, Gemini CLI)

- Node 22, ES modules, zero runtime npm dependencies. Gemini is called by plain `fetch` to the Interactions API (`backend/proxy/providers/gemini.js`); do not add an SDK.
- Every model id, thinking level, limit and voice lives in `backend/config/models.js` and nowhere else.
- The server binds `0.0.0.0` and reads `PORT` (default 8080); `GET /healthz` returns `{"status":"ok"}`.
- `GEMINI_API_KEY` comes from `.env` locally or the environment on Cloud Run (Secret Manager). Never hardcode it, log it, or send it to the phone.
- The guide cache is the only state on disk: `GUIDES_DIR` (a Cloud Storage volume on Cloud Run). Sessions are in memory, so keep `--max-instances=1`.
- Run `npm test` after any change; run `npm run check` with the real key before a demo.
