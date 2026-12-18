import { readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Cloudflare Workers Static Assets already handles SPA fallback through
// wrangler.jsonc. A _redirects file can conflict with that fallback and
// cause Cloudflare error 100324, so remove any such file before deployment.
const roots = [
  resolve('_redirects'),
  resolve('public/_redirects'),
  resolve('dist/_redirects'),
];

for (const file of roots) {
  await rm(file, { force: true });
}

async function removeRedirectFiles(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }

  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      await removeRedirectFiles(fullPath);
    } else if (entry.isFile() && entry.name.toLowerCase() === '_redirects') {
      await rm(fullPath, { force: true });
      console.log(`Removed conflicting Cloudflare redirects file: ${fullPath}`);
    }
  }
}

await removeRedirectFiles(resolve('dist'));
console.log('Cloudflare deployment assets prepared; SPA fallback is configured in wrangler.jsonc.');
