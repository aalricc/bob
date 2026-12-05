# BoB

BoB is a phone web app that helps you use or fix a home device.
1. Point the camera at the device and ask.
2. BoB finds the device's guide once.
3. It walks you through the fix one step at a time: a drawn picture of your device with the buttons to press circled and numbered, one line of text, and the same line spoken aloud.

**BoB works with any device.** Point it at a washing machine, a router, a remote or a coffee machine: it identifies the exact model, finds that model's manual (or a video or web guide), and guides from it. If no guide exists, it works from the labels on the device. Nothing is built for one device.

The TI-84 Plus CE graphing calculator is only the device in the 3-minute demo recording.

Every model call is Gemini. The voice is Gemini TTS and speech-to-text, with the browser's own voice only when the server has no voice at all. Hosting is Google Cloud Run.

Once the device is named, Gemini's image model (Nano Banana) draws a clean front view of that exact model from its name and a short description of the unit's edition (colours, key layout), never from your photo. A vision call then finds every button on that picture. Each step circles its buttons on the picture, numbered 1, 2, 3 when a step presses several.

Other faces are drawn only when a step needs one. If a step says "Turn the case over", BoB draws the back from its own front picture, the picture turns to it, and the ring goes on the control there. Each face is drawn once per device and saved next to its guide. `guides_seed/` ships the TI-84 picture, so a fresh deploy never redraws it.

## How it works: 7 stages, one tap = one request

| Stage | What happens | Model / thinking |
|---|---|---|
| 1. Snap & Ask | The phone sends one photo plus your typed or spoken question. Code guardrails run first, before any model: no mains, no opening the case, no password resets. | none |
| 2. Spot Model & Screen | Photo → exact `device_id` (e.g. `ti_84_plus_ce`) + what the screen shows. If `guides_cache/<device_id>.txt` exists, skip to stage 4. | `gemini-4-hydrogen` / low |
| 3. Fetch & Save Guide | Once per device, in order: official manual → YouTube walkthrough → web/forum → `VISUAL_FALLBACK_ONLY`. Saved to `guides_cache/`. | `gemini-4-neon` + Google Search + URL context / low |
| 4. Slice Guide (MIT RLM) | A guide of up to 100,000 characters goes to the model whole, in one call. A longer one sits in a Python REPL, never in the prompt, and the model writes code to read only the 25–40 lines it needs. | `gemini-4-hydrogen` / medium (sub-calls low) |
| 5. Point, Show & Speak | The same session returns the step: text, the buttons to ring (`keys`) and the face they are on (`view`), source badge. The next two steps are written while you do this one. | `gemini-4-hydrogen` / medium |
| 6. Next step / I'm stuck | You do the step on the picture and tap **Next step** → the step already written, or done. **I'm stuck** brings back the camera and the mic: say or type the problem → stage 7. | `gemini-4-hydrogen` / medium |
| 7. Smart Rescue | Reads what went wrong plus wider guide slices, and injects a corrective step. | `gemini-4-neon` + RLM / high |

- Four things run in the background after a reply: the guide search, the picture drawing, the next steps being written, and the voice for each line. The phone never polls.
- The one endpoint is `POST /api/bob {action: 'ask'|'done'|'help'|'check_in', image, user_text, session_id, at_step}`.
- All models, levels and limits live in `backend/config/models.js`.

## Run locally

Needs Node 22+ and `python3` (for long guides only). On Windows the Python REPL tests fail on their own: they pass on Linux and macOS. There are no runtime dependencies; Playwright is the only dev dependency.

```sh
npm install                          # dev dependency only (Playwright)
echo 'GEMINI_API_KEY=...' > .env     # the key lives here and nowhere else
npm run check                        # tries every model, level, tool and input; prints ALL OK or FIX: lines
npm start                            # http://localhost:8080
npm run phone                        # the same, plus a cloudflared https URL to open on a phone
```

Tests need no key. They use the scripted provider in `tests/fixtures/`.

```sh
npm test                             # unit tests + Playwright e2e → evidence/v2/scripted/
npm run live -- --dry                # live harness without a key: emulator loads, screenshot, click mapping
```

## Real-key steps (run in Antigravity, on the hackathon credits)

1. Put the key in `.env`, or in the `GEMINI_API_KEY` env var.
2. `npm run check` must end with `ALL OK`. A `FAILED` line comes with a `FIX:` naming the one line to change in `backend/config/models.js`. The YouTube check is optional: if it fails, set `video: false`.
3. `npm run live` runs a closed loop on the web TI-84 emulator (https://ti84calc.com/ti84), with two university-level tasks as separate cases:
   - `calculator-matrix`: multiply [[1,2],[3,4]] by [[5,6],[7,8]]
   - `calculator-stats`: mean and standard deviation of 4, 8, 15, 16, 23, 42

   For each case:
   - BoB looks at the calculator and says a step.
   - The harness clicks the key BoB circled, then checks in with a new screenshot.
   - This repeats until done (at most 30 steps).
   - Evidence goes to `evidence/v2/<case>/`:
     - `NN-step.png` with BoB's circle and arrow
     - `run.json` with every call's route, model, level, ms, RLM iterations and slice/guide chars, plus a `hit` per step (did the click land on the key the step names)

   Run one case with `npm run live -- matrix` or `npm run live -- stats`.

## Deploy to Cloud Run (JustBuildLah workshop steps, adapted for BoB)

The live service is linked to the GitHub repo and redeploys on every commit to `main`, so a fix needs no manual deploy: merge it into `main`. The steps below set the service up the first time, or rebuild it from scratch.

Run this in Cloud Shell, in the Google Cloud project that holds the hackathon credits. BoB is Node 22 + python3, so it uses its own `Dockerfile`, not the workshop's `requirements.txt` / `main.py`.

```sh
# 1. Project, region, APIs (workshop Section 1)
export PROJECT_ID=$(gcloud config get-value project)
export REGION=asia-southeast1
export SERVICE_NAME=bob
export REPO_NAME=justbuildlah-repo
export BUCKET=${PROJECT_ID}-bob-guides
gcloud config set run/region $REGION
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com storage.googleapis.com
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format="value(projectNumber)")
export SA=${PROJECT_NUMBER}-compute@developer.gserviceaccount.com

# 2. Code
git clone https://github.com/chicksay/bob.git && cd bob

# 3. Key in Secret Manager (workshop Section 3, Option A)
export KEY="AIza...your key..."
gcloud secrets create gemini-api-key --replication-policy=automatic
printf "%s" "$KEY" | gcloud secrets versions add gemini-api-key --data-file=-
gcloud secrets add-iam-policy-binding gemini-api-key --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor

# 4. Bucket for the guide cache (BoB-only: keeps each device's manual across restarts)
gcloud storage buckets create gs://$BUCKET --location=$REGION
gcloud storage buckets add-iam-policy-binding gs://$BUCKET --member="serviceAccount:$SA" --role=roles/storage.objectUser

# 5. Build (workshop Section 5, steps 1-2)
gcloud artifacts repositories create $REPO_NAME --repository-format=docker --location=$REGION
gcloud builds submit --tag $REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME:1.0.0

# 6. Deploy (workshop Section 5, step 3, Option A, plus BoB's flags)
gcloud run deploy $SERVICE_NAME \
  --image $REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME:1.0.0 \
  --region $REGION --allow-unauthenticated \
  --set-secrets=GEMINI_API_KEY=gemini-api-key:1 \
  --add-volume name=guides,type=cloud-storage,bucket=$BUCKET \
  --add-volume-mount volume=guides,mount-path=/mnt/guides \
  --set-env-vars GUIDES_DIR=/mnt/guides \
  --timeout=600 --max-instances=1 --memory=1Gi --no-cpu-throttling

# 7. Check
export SERVICE_URL=$(gcloud run services describe $SERVICE_NAME --region $REGION --format='value(status.url)')
curl -i $SERVICE_URL/api/health     # HTTP/2 200 {"ok":true,...}
gcloud run services logs read $SERVICE_NAME --region $REGION --limit 50
```

- `--timeout=600`: finding a manual for a new device runs in the background of a request and can take minutes.
- `--max-instances=1`: sessions live in memory, so every tap must reach the same instance.
- `--memory=1Gi`: room for the Python REPL and the guide text.
- `--no-cpu-throttling`: the picture, the next steps and the voice are made after the reply is sent. Without it Cloud Run pauses the CPU and they stall.
- **Do NOT run the workshop's `--concurrency 1` step on BoB.** With one instance it makes every judge wait in line, and with more instances it breaks sessions.
- The workshop's `BADGE_TEXT` revision demo does not apply; any `--update-env-vars` change still makes a new revision the same way.
- Cloud Run sets `PORT`. BoB listens on `0.0.0.0:$PORT`, serves the phone app on the same https URL (so the camera works), and answers `/api/health` (Cloud Run reserves `/healthz` for itself).
- After the event, rotate the key (workshop Section 6, "Post-Event Key Rotation").

## On the day

### 1. Demo recording (TI-84)

A friend holds a **real TI-84 Plus CE** up to the phone camera. The web emulator (`npm run live`) is only the pre-demo check.

1. `npm run check` → `ALL OK`. Optionally run `npm run live` for an end-to-end check on the emulator.
2. Open the Cloud Run URL on the phone, tap **Start**, and allow camera and microphone.
3. **Cache first.** Hold up the same TI-84 and ask one question before recording, so its manual is cached. This runs stage 3, the slow part (up to a few minutes), and saves `guides_cache/ti_84_plus_ce.txt`. Every later ask takes the hot path.
4. **Frame it.** Fill most of the camera with the calculator, keys facing the phone, tilted a little to avoid screen glare.
   - **Check the cache.** `GET /api/health` on the Cloud Run URL prints `cache: {...}` with the cached manuals and pictures. It must say `"dir":"/mnt/guides"` (the bucket); otherwise add the bucket volume and `GUIDES_DIR=/mnt/guides` as in step 6 above. Cached devices cost no manual search and no drawing.
   - **Check the picture.** The first ask draws the TI-84 (up to a minute; step 1 waits for it). From then on it is the guide on top of every step. If it looks wrong, delete `ti_84_plus_ce.diagram.jpg` and `ti_84_plus_ce.keys.json` from the bucket and tap Ask again; it is redrawn. If it fails, Console shows a `diagram failed` row with the reason (model id, time limit, rate limit), and the next tap tries again, up to 3 times; after that, redeploy.
   - **Pin the voice (once).** Get the id of the voice you like: `gcloud storage cat gs://$BUCKET/_voice.json`, or the Cloud Run log line `voice in use: voice_…`. Run `gcloud run services update bob --region asia-southeast1 --update-env-vars BOB_VOICE_ID=voice_…` so the same voice is used on every start, even if the bucket file is lost.
5. Task 1, typed: tap Ask with no words → "This is the TI-84 Plus CE. What do you need help with?" → type "How do I multiply two 2x2 matrices, [[1,2],[3,4]] times [[5,6],[7,8]]?" → follow the numbered circles on the picture → **Next step** after each step → done. The path is MATRIX → EDIT → dimensions → entries → QUIT → [A]*[B] → ENTER.
6. Task 2, spoken: tap **Speak**, say "How do I get the mean and standard deviation of 4, 8, 15, 16, 23, 42?", tap again to stop. Midway, tap **I'm stuck**, show the calculator and say what went wrong.
7. Open **Console** to show the trace: every stage, model, thinking level and timing, and how few guide characters each RLM slice read.

### 2. Judges testing anything

Judges open the deployed Cloud Run URL with whatever device they have.

1. Keep the service warm: `--max-instances=1` and the guide cache in the bucket.
2. On a device BoB has never seen:
   - Step 1 arrives in about 10–20 s, read from the photo (badge "Reading your device").
   - Meanwhile BoB searches for the manual (official → video → web; a slow or failed source moves on to the next) and saves it.
   - From the next step on, the badge shows the real source.
   - If nothing is found, the device stays "Reading your device". If the search errored, the next tap tries again.
3. Tips for them:
   - Fill the camera with the device and its labels.
   - Show the model label if BoB asks.
   - Use the pen to circle the part you mean.
   - Tap **Next step** after each step, or **I'm stuck** and say what is wrong.
4. BoB refuses mains wiring, opening the case, and password or account resets, and says to ask a technician.

## Known unproven

These need the real key or a real phone. None of them has been run yet.

- Real mic quality on a phone.
- How well Nano Banana copies the real key layout, and how tightly the `keys` call boxes each button on the drawing (`npm run check` only checks that a picture comes back).
- The Playwright e2e (`npm run test:e2e`) on Windows: it needs the Python REPL, which does not start there.
