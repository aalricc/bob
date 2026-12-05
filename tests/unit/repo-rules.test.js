// Rules that used to be prose in GEMINI.md / CLAUDE.md, now checked on every `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const appCode = tracked.filter((f) => /^(backend|phone|scripts)\/.*\.js$/.test(f) && !f.endsWith('.test.js'));

test('zero runtime npm dependencies; Node 22+ ES modules', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  assert.equal(pkg.type, 'module');
  assert.match(pkg.engines.node, />=\s*2[2-9]/);
});

test('app code imports only relative files and node: built-ins (no SDK)', () => {
  const bad = appCode.flatMap((f) =>
    [...read(f).matchAll(/(?:^|\n)\s*import\s[^'"]*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]/g)]
      .map((m) => m[1] ?? m[2])
      .filter((spec) => !/^(\.{1,2}\/|node:)/.test(spec))
      .map((spec) => `${f}: ${spec}`),
  );
  assert.deepEqual(bad, []);
});

test('model ids appear only in backend/config/models.js', () => {
  const bad = appCode.filter((f) => !f.startsWith('backend/config/') && /['"`]gemini-\d/.test(read(f)));
  assert.deepEqual(bad, []);
});

test('no Gemini API key is committed', () => {
  const text = tracked.filter((f) => !/\.(png|jpe?g|gif|mp4|ico|woff2?)$/i.test(f));
  assert.deepEqual(text.filter((f) => /AIza[0-9A-Za-z_-]{35}/.test(read(f))), []);
});

test('commit-msg hook refuses a Claude co-author line, allows a plain message', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bob-hook-'));
  const run = (msg) => {
    writeFileSync(join(dir, 'msg'), msg);
    try {
      execFileSync('sh', [join(ROOT, '.githooks/commit-msg'), join(dir, 'msg')], { stdio: 'pipe' });
      return 0;
    } catch (e) {
      return e.status;
    }
  };
  assert.equal(run('Fix arrow\n\nCo-Authored-By: Claude Opus <noreply@anthropic.com>\n'), 1);
  assert.equal(run('Fix arrow\n'), 0);
});
