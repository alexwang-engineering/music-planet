// The renderer's main code is an inline <script type="module"> in
// app/index.html, so `npm run check` (node --check on each .js file) never
// reads it. These tests parse it, check that every module it imports exists
// and exports the names it asks for, and that `npm run check` lists every
// helper file, so a new app/*.js cannot be forgotten there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'app/index.html'), 'utf8');

/** Every inline script: { module, code, line } (line = where it starts in index.html). */
function inlineScripts() {
  const out = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    if (/\ssrc=/.test(attrs)) continue;
    out.push({
      module: /type=["']module["']/.test(attrs),
      code: m[2],
      line: html.slice(0, m.index).split('\n').length,
    });
  }
  return out;
}

function syntaxError(code, ext) {
  const dir = mkdtempSync(join(tmpdir(), 'nebula-inline-'));
  const file = join(dir, `inline${ext}`);
  try {
    writeFileSync(file, code);
    const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    return r.status === 0 ? null : r.stderr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('index.html has its module script and every inline script parses', () => {
  const scripts = inlineScripts();
  assert.ok(scripts.some(s => s.module), 'expected the renderer module script');
  for (const s of scripts) {
    // Pad with blank lines so an error message points at the right line of index.html.
    const err = syntaxError('\n'.repeat(s.line - 1) + s.code, s.module ? '.mjs' : '.js');
    assert.equal(err, null, `inline script starting at index.html:${s.line} does not parse:\n${err}`);
  }
});

/** Names a module exports, read from its source. */
function exportedNames(source) {
  const names = new Set();
  for (const m of source.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name) names.add(name);
    }
  }
  if (/export\s+default\b/.test(source)) names.add('default');
  return names;
}

test('every local module the renderer imports exists and exports what is imported', () => {
  const code = inlineScripts().filter(s => s.module).map(s => s.code).join('\n');
  const imports = [...code.matchAll(/import\s+([\s\S]*?)\s+from\s+['"](\.{1,2}\/[^'"]+)['"]/g)];
  assert.ok(imports.length > 0, 'expected local imports in the renderer');
  for (const [, clause, spec] of imports) {
    const file = join(root, 'app', spec);
    assert.ok(existsSync(file), `index.html imports ${spec}, which does not exist`);
    const named = clause.match(/\{([^}]*)\}/);
    if (!named) continue;
    const exported = exportedNames(readFileSync(file, 'utf8'));
    for (const part of named[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0].trim();
      if (name) assert.ok(exported.has(name), `index.html imports { ${name} } from ${spec}, which does not export it`);
    }
  }
});

test('npm run check covers main.js and every file in lib/ and app/', () => {
  const check = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts.check;
  const files = [
    'main.js',
    ...readdirSync(join(root, 'lib')).filter(f => f.endsWith('.js')).map(f => `lib/${f}`),
    ...readdirSync(join(root, 'app')).filter(f => f.endsWith('.js')).map(f => `app/${f}`),
  ];
  const missing = files.filter(f => !check.includes(`node --check ${f}`));
  assert.deepEqual(missing, [], `add these to "check" in package.json: ${missing.join(', ')}`);
});
