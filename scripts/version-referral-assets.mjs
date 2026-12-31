import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';

for (const entry of ['public/recomienda/index.html', 'public/recomienda/confirmacion/index.html', 'public/cajita/index.html', 'public/cajita/confirmacion/index.html', 'public/baja/index.html', 'public/taller/index.html']) {
  let html = await readFile(entry, 'utf8');
  const references = [...html.matchAll(/\b(?:href|src)="(\/(?!\/)[^"?#]+\.(?:css|js)|\/(?:cajita|recomienda)\/set-tallat-[^"/]+\.webp|\/taller\/(?:forma|esmalte|pieza)\.webp)"/g)];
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
