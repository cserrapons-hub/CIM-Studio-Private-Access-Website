import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onRequest } from '../functions/_middleware.js';

for (const page of ['recomienda/index.html','recomienda/confirmacion/index.html','cajita/index.html']) {
test(`built ${page} uses fingerprinted copies of all local style and script dependencies`, () => {
  const read = path => readFileSync(path);
  const source = read(page).toString();
  const built = read('public/' + page).toString();
  const assets = [...source.matchAll(/\b(?:href|src)="(\/(?!\/)[^"?#]+\.(?:css|js))"/g)];
  assert.ok(assets.length >= (page.startsWith('cajita/')?2:4));
  for (const [, url] of assets) {
    const bytes = read('public' + url);
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    const name = url.replace(/^\/((?:recomienda|cajita)\/)?(.*)\.(css|js)$/, (_, dir, file, ext) =>
      dir ? `/${dir}version-${file}.${digest}.${ext}` : `/recomienda-version-${file}.${digest}.${ext}`);
    assert.ok(built.includes(`"${name}"`));
    assert.ok(!built.includes(`"${url}"`));
    assert.deepEqual(read('public' + name), bytes);
  }
});
}

test('referral navigation revalidates with or without tracking parameters and keeps private links uncacheable', async () => {
  for (const [suffix, expected] of [
    ['', 'public, max-age=0, must-revalidate'],
    ['?utm_source=chatgpt.com', 'public, max-age=0, must-revalidate'],
    ['?utm_source=chatgpt.com&acceso=test', 'no-store']
  ]) {
    const response = await onRequest({
      request: new Request('https://cimstudio.es/recomienda/' + suffix),
      env: {},
      next: async () => new Response('html', { headers: { 'Cache-Control': 'public, max-age=14400' } })
    });
    assert.equal(response.headers.get('Cache-Control'), expected);
  }
});
