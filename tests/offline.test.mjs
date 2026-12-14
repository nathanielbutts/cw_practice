import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

test('the offline shell includes every app module under the GitHub Pages project path', async () => {
  const project = 'https://nathanielbutts.github.io/cw_practice/';
  const files = new Set();
  const handlers = new Map();
  const source = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  runInNewContext(source, {
    URL,
    Request,
    self: {
      registration: { scope: project },
      addEventListener: (event, handler) => handlers.set(event, handler),
    },
    caches: {
      open: async () => ({
        addAll(requests) {
          for (const request of requests) files.add(request.url);
        },
      }),
    },
  });
  let installing;
  handlers.get('install')({ waitUntil: promise => { installing = promise; } });
  await installing;
  const modules = (await readdir(new URL('../js/', import.meta.url), { recursive: true }))
    .filter(path => path.endsWith('.js'));
  for (const path of modules) assert.ok(files.has(project + 'js/' + path), path);
  assert.ok(files.has(project + 'index.html'));
  assert.ok(files.has(project + 'firmware/xiao-browser/code.py'));
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.equal(new URL(manifest.start_url, project).href, project);
  assert.equal(new URL(manifest.scope, project).href, project);
  for (const icon of manifest.icons) assert.ok(files.has(new URL(icon.src, project).href), icon.src);
  for (const url of files) await readFile(new URL('../' + url.slice(project.length), import.meta.url));
});
