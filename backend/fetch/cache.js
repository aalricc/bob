// guides_cache/<device_id>.txt: one file per device. Line 1 is `SOURCE: <badge> <url>`, or the whole file is the fallback marker.
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { BADGES, ID_RE } from '../contracts/common.js';
import { BobError } from '../contracts/errors.js';

export { ID_RE };
export const FALLBACK = 'VISUAL_FALLBACK_ONLY';

// Every path is built here, and only from an id that passed ID_RE.
export function checkId(id) {
  if (!ID_RE.test(String(id))) throw new BobError('bad_request', `device id refused: ${JSON.stringify(String(id).slice(0, 80))}`, { component: 'fetch', stage: 3 });
  return id;
}
const pathFor = (dir, id) => join(dir, `${checkId(id)}.txt`);

export async function listIds(dir) {
  try {
    return (await readdir(dir)).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).filter((id) => ID_RE.test(id));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

export async function getGuide(dir, id) {
  let content;
  try {
    content = await readFile(pathFor(dir, id), 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  if (content.trim() === FALLBACK) return { text: '', badge: 'Reading your device', source_url: '', fallback: true };
  const nl = content.indexOf('\n');
  const header = nl === -1 ? content : content.slice(0, nl);
  const text = nl === -1 ? '' : content.slice(nl + 1);
  const rest = header.replace(/^SOURCE:\s*/, '');
  const badge = BADGES.find((b) => rest.startsWith(b)) ?? 'Web Guide';
  return { text, badge, source_url: rest.slice(badge.length).trim(), fallback: false };
}

export async function putGuide(dir, id, content) {
  const target = pathFor(dir, id);
  await mkdir(dir, { recursive: true });
  const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, content, 'utf8');
  await rename(tmp, target); // atomic on the same filesystem: readers see the old file or the new one, never half
}
