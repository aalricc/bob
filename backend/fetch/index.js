// Stage 3: find the device's guide once, in waterfall order, and save it to guides_cache/<device_id>.txt.
import { API, RLM } from '../config/models.js';
import { log } from '../contracts/log.js';
import { stripOrders } from '../rules/index.js';
import { checkId, FALLBACK, getGuide, putGuide } from './cache.js';
import { parts, SYSTEM, videoParts } from './prompt.js';
import { FOUND, VIDEOS } from './schema.js';

const YOUTUBE = /^https:\/\/(www\.|m\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{6,}/;
const got = (d) => d.found && d.guide_text.trim() ? d : null;

// Each tier returns { source_url, guide_text } or null. Errors propagate: nothing is saved on an error.
const TIERS = [
  ['Official Manual', 'manual', async (device, ctx) =>
    got((await ctx.callModel({ route: 'fetch', system: SYSTEM.manual, parts: parts(device), schema: FOUND, search: true, retrySlow: false }, { stage: 3, note: 'tier 1 manual' })).data)],
  ['Video Guide', 'video', async (device, ctx) => {
    if (!API.video) return null;
    const { data: v } = await ctx.callModel({ route: 'fetch', system: SYSTEM.videos, parts: parts(device), schema: VIDEOS, search: true, retrySlow: false }, { stage: 3, note: 'tier 2 find videos' });
    const url = v.found ? v.urls.find((u) => YOUTUBE.test(u)) : null; // model output from the web: only real YouTube links go on
    if (!url) return null;
    const { data } = await ctx.callModel({ route: 'fetch.video', system: SYSTEM.video, parts: videoParts(device, url), schema: FOUND, retrySlow: false }, { stage: 3, note: 'tier 2 video' });
    return got(data) && { ...data, source_url: data.source_url || url };
  }],
  ['Web Guide', 'web', async (device, ctx) =>
    got((await ctx.callModel({ route: 'fetch', system: SYSTEM.web, parts: parts(device), schema: FOUND, search: true, retrySlow: false }, { stage: 3, note: 'tier 3 web' })).data)],
];

export async function run({ device_id, make, model }, ctx) {
  const device = { device_id: checkId(device_id), make, model }; // refuse a bad id before spending any model call
  let failed = null;
  for (const [badge, name, tier] of TIERS) {
    let hit;
    try {
      hit = await tier(device, ctx);
    } catch (e) {
      // Too slow or broken: try the next source instead of giving up (user's choice).
      failed ??= e;
      log('fetch', 3, `${device_id}: ${name} tier failed (${e.code ?? e.message}), trying the next one`);
      continue;
    }
    if (!hit) continue;
    const { text, dropped } = stripOrders(hit.guide_text);
    if (dropped) log('fetch', 3, `${device_id}: dropped ${dropped} line(s) that looked like orders`);
    const url = String(hit.source_url).replace(/\s+/g, ''); // one header line, whatever the model sent
    await putGuide(ctx.guidesDir, device_id, `SOURCE: ${badge} ${url}\n${text.slice(0, RLM.guideChars)}`);
    log('fetch', 3, `${device_id}: saved ${name} guide, ${text.length} chars`);
    return getGuide(ctx.guidesDir, device_id);
  }
  // Only reached when every tier answered found:false. An error never gets here.
  // Only a clean "found nothing" from every tier earns the marker; one error means try again next time.
  if (failed) throw failed;
  await putGuide(ctx.guidesDir, device_id, FALLBACK);
  log('fetch', 3, `${device_id}: no guide found, saved ${FALLBACK}`);
  return getGuide(ctx.guidesDir, device_id);
}
