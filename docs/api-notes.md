# Gemini Interactions API notes (for BoB)

Read 2026-12-05. Every `ai.google.dev/gemini-api/docs/*` URL now 301-redirects to `aistudio.google.com/docs/*`; the URLs below are the pages actually read.
"Verbatim" = copied from the page. "Unverified" = only seen in a summary of a long page; confirm with `npm run check`.

## 1. Request

- `POST https://generativelanguage.googleapis.com/v1beta/interactions`, headers `Content-Type: application/json` and `x-goog-api-key: <key>` (verbatim curl, https://aistudio.google.com/docs/interactions-overview).
- **`Api-Revision`**: the image-understanding REST example sends `Api-Revision: 2026-05-20` (https://aistudio.google.com/docs/image-understanding). The overview and API reference do not mention it; versioning is otherwise in the path (`/v1beta/`, stable `/v1/` also exists). → Send `Api-Revision: 2026-05-20`; `npm run check` should prove it is accepted.
- Body fields (https://aistudio.google.com/api-reference/interactions-api, Interaction resource, verbatim):
  - `model`: string, e.g. `"gemini-4-hydrogen"`.
  - `input`: "Content or Content array or Step array or string". Text block: `{"type": "text", "text": "..."}`.
  - `system_instruction`: `string`. Applies only to the interaction it is sent with; resend every call.
  - `generation_config`: `{ "thinking_level": "low" | "medium" | "high" | "xhigh" | "minimal", "max_output_tokens", "seed", ... }`.
  - `response_format`: `{ "type": "text", "mime_type": "application/json", "schema": { ...JSON schema... } }`. `minLength`/`maxLength`/`minProperties`/`maxProperties`/`uniqueItems`/`contains` are **ignored** (validate lengths ourselves). Schemas too complex → `400 INVALID_ARGUMENT`.
  - `tools`: `[{"type": "google_search"}, {"type": "url_context"}]` (verbatim, https://aistudio.google.com/docs/google-search and https://aistudio.google.com/docs/url-context).
  - `store`: boolean. Default stores (paid 55 days, free 1 day). `store: false` = stateless; it disables `previous_interaction_id` and background mode. BoB uses `store: false`, single-turn.

```json
{
  "model": "gemini-4-hydrogen",
  "system_instruction": "...",
  "input": [
    { "type": "text", "text": "..." },
    { "type": "image", "data": "<base64>", "mime_type": "image/jpeg" }
  ],
  "generation_config": { "thinking_level": "low" },
  "response_format": { "type": "text", "mime_type": "application/json", "schema": { "type": "object", "properties": {}, "required": [] } },
  "tools": [{ "type": "google_search" }, { "type": "url_context" }],
  "store": false
}
```

## 2. Response

(https://aistudio.google.com/api-reference/interactions-api, https://aistudio.google.com/docs/google-search)

- Top level: `id, created, updated, model, object: "interaction", status, steps, usage`. There is **no `outputs[]`**.
- Final text: the step with `"type": "model_output"` → `content[]` → `{"type": "text", "text": "..."}`. With JSON output, `JSON.parse` that text. If there are several text blocks, join them.
- Citations: `annotations[]` on that text block, `{"type": "url_citation", url, title, start_index, end_index}` (indexes in bytes). Tool steps: `google_search_call`, `google_search_result`, `url_context_call`, `url_context_result` (per-URL status `success | error | paywall | unsafe`).
- `status`: `in_progress, requires_action, completed, failed, cancelled, incomplete` (e.g. hit max tokens), `requires_continuation`. Treat anything but `completed` as an error (`incomplete` → likely truncated JSON → `bad_output`).
- `usage`: `total_input_tokens, total_output_tokens, total_thought_tokens, total_tokens, ...`.
- Error body (https://aistudio.google.com/docs/api-errors): `{"error": {"code": "invalid_request", "message": "..."}}`. Code → HTTP:
  - 400 `invalid_request`/`failed_precondition`/`parameter_unknown`, 401 `authentication`, 402 `payment_required`, 403 `permission_denied`, 404 `not_found`/`model_not_found`
  - 429 `rate_limit_exceeded`/`quota_exceeded`/`too_many_requests`, 500 `api_error`, 503 `service_unavailable`, 504 `deadline_exceeded`
  - Retry only 408/429/5xx (https://aistudio.google.com/docs/troubleshooting). Never retry 400/402/403.

## 3. Image block (base64 JPEG)

Verbatim, https://aistudio.google.com/docs/image-understanding ("Passing inline image data", REST):

```json
{ "type": "image", "data": "<base64, no data: prefix>", "mime_type": "image/jpeg" }
```

Total request (text + inline bytes) ≤ 20 MB. Optional `resolution`: `low | medium | high | ultra_high` (unverified).

## 4. Video block (YouTube URL)

https://aistudio.google.com/docs/video-understanding ("Pass YouTube URLs", Interactions REST example):

```json
{ "type": "video", "uri": "https://www.youtube.com/watch?v=9hE5-98ZeCg" }
```

- No `mime_type` and no `data`.
- **Preview** feature. Public videos only (not private or unlisted). Up to 10 videos per request. Free tier allows 8 h of YouTube per day.
- The spec called this unconfirmed. It is now documented, but keep it as the optional item in `npm run check`.

## 5. Models and thinking levels

https://aistudio.google.com/docs/models, https://aistudio.google.com/docs/thinking

| id | exists | thinking_level allowed | default |
|---|---|---|---|
| `gemini-4-hydrogen` | yes | low, medium, high, xhigh | high |
| `gemini-4-neon` | yes | low, medium, high, xhigh | high |

- `minimal` is "Not supported on Gemini 4 models".
- Both models have a 1M-token context.
- Other ids: `gemini-4-carbon`; `gemini-4-argon` (deprecated, routed to carbon after 2026-12-15); `gemini-4-live`.
- Every level in the spec's ROUTES (low, medium, high) is valid for its model.

## 6. Structured output + google_search + url_context

**Yes, allowed.** https://aistudio.google.com/docs/structured-output, "Structured outputs with tools":

- "Gemini 4 and Gemini 3 let you combine Structured Outputs with built-in tools, including Grounding with Google Search, URL Context, ..."
- It is marked **Preview** and lists `gemini-4-neon` and `gemini-4-hydrogen`.
- The example sends `tools: [{"type":"google_search"},{"type":"url_context"}]` together with `response_format` (`application/json` + `schema`).
