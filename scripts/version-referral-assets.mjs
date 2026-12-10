import { createHash } from 'node:crypto';
import { copyFile, readFile, rm, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';

for (const entry of ['public/recomienda/index.html', 'public/recomienda/confirmacion/index.html', 'public/cajita/index.html', 'public/cajita/confirmacion/index.html', 'public/baja/index.html']) {
  let html = await readFile(entry, 'utf8');
  if (entry === 'public/cajita/index.html') {
    const host = new URL(process.env.CF_PAGES_URL || 'https://local.invalid').hostname;
    const sandbox = host === 'cim-referrals-test.pages.dev' || host.endsWith('.cim-referrals-test.pages.dev');
    let provisional = false;
    for (const [slot, filename] of [['hand', 'taza-en-mano.webp'], ['seal', 'taza-sello-cabra.webp']]) {
      const sandboxFile = 'sandbox-' + filename;
      const slotMarkup = new RegExp('<template id="cajita-photo-' + slot + '">(<img[^>]+>)</template>');
      await rm('public/cajita/' + sandboxFile, {force: true});
      try {
        await copyFile('cajita/' + filename, 'public/cajita/' + filename);
        html = html.replace(slotMarkup, '$1');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        if (!sandbox) continue;
        await copyFile('cajita/' + sandboxFile, 'public/cajita/' + sandboxFile);
        html = html.replace(slotMarkup, (_match, img) => img
          .replace('/cajita/' + filename, '/cajita/' + sandboxFile)
          .replace('alt="', 'alt="Ilustración provisional generada con IA. '));
        provisional = true;
      }
    }
    if (provisional) html = html.replace('class="cajita-photo-note" hidden', 'class="cajita-photo-note"');
  }
  const references = [...html.matchAll(/\b(?:href|src)="(\/(?!\/)[^"?#]+\.(?:css|js))"/g)];
  const versions = new Map();
  for (const [, url] of references) {
    if (versions.has(url)) continue;
    const bytes = await readFile('public' + url);
    const extension = posix.extname(url);
    const prefix = posix.dirname(url) === '/' ? 'recomienda-version-' : 'version-';
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    // Keep the original directory so relative font URLs in styles.css still resolve.
    const versioned = posix.join(posix.dirname(url), prefix + posix.basename(url, extension) + '.' + digest + extension);
    await writeFile('public' + versioned, bytes);
    versions.set(url, versioned);
  }
  await writeFile(entry, html.replace(/\b(href|src)="([^"]+)"/g, (match, attribute, url) =>
    versions.has(url) ? `${attribute}="${versions.get(url)}"` : match
  ));
}
