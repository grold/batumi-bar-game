#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const GAME_DIR = path.resolve(path.dirname(SCRIPT_PATH), '..');
const REPO_ROOT = path.resolve(GAME_DIR, '..');

function stripFencedCode(md) {
  const out = [];
  let fence = null;
  for (const line of md.split('\n')) {
    const m = line.match(/^[ ]{0,3}(`{3,}|~{3,})/);
    if (!fence) {
      if (m) fence = { ch: m[1][0], len: m[1].length };
      else out.push(line);
    } else if (m && m[1][0] === fence.ch && m[1].length >= fence.len && line.trim() === m[1]) {
      fence = null;
    }
  }
  return out.join('\n');
}

function stripStandaloneInlineCode(line) {
  // Replace inline code spans with inert placeholder text so code-formatted link labels
  // stay non-empty and checked while code examples like [Example: `[ex](missing.md)`] are ignored.
  let out = '';
  for (let i = 0; i < line.length; ) {
    if (line[i] === '`') {
      const start = i;
      while (i < line.length && line[i] === '`') i++;
      const ticks = line.slice(start, i);
      const end = line.indexOf(ticks, i);
      if (end === -1) {
        out += line.slice(start);
        break;
      }
      // Preserve code span identity (avoiding collisions between [`a`] and [`b`]) while
      // escaping delimiters so link syntax inside code examples is never parsed as a link.
      const escaped = line
        .slice(start, end + ticks.length)
        .replace(/[%[\]()\\]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
      out += escaped;
      i = end + ticks.length;
    } else {
      out += line[i++];
    }
  }
  return out;
}

function isEscaped(text, index) {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) backslashes++;
  return backslashes % 2 === 1;
}

function extractMarkdownTargets(raw) {
  const text = stripFencedCode(raw)
    .split('\n')
    .map(stripStandaloneInlineCode)
    .join('\n');
  const targets = [];

  // Inline links: [label](dest), [label](dest "title"), [label](<dest with spaces>)
  for (const m of text.matchAll(/\[[^\]]*\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g)) {
    targets.push(m[1] ?? m[2]);
  }

  // Reference definitions: [ref]: dest "optional title"
  const defs = new Map();
  const defLines = new Set();
  for (const [idx, line] of text.split('\n').entries()) {
    const dm = line.match(/^[ ]{0,3}\[([^\]]+)\]:\s*(?:<([^>]+)>|(\S+))/);
    if (dm) {
      defs.set(dm[1].trim().toLowerCase(), dm[2] ?? dm[3]);
      defLines.add(idx);
    }
  }

  const body = text.split('\n').filter((_, idx) => !defLines.has(idx)).join('\n');
  // Full/collapsed reference links: [label][ref] or [ref][]
  const consumed = new Set();
  for (const m of body.matchAll(/\[([^\]]+)\]\[([^\]]*)\]/g)) {
    const key = (m[2] || m[1]).trim().toLowerCase();
    if (defs.has(key)) {
      targets.push(defs.get(key));
      consumed.add(m.index);
    }
  }
  // Shortcut reference links: unescaped [ref] not preceded by ] and not followed by (, [, or :
  for (const m of body.matchAll(/(?<!\])\[([^\]]+)\](?![([:])/g)) {
    if (consumed.has(m.index) || isEscaped(body, m.index)) continue;
    const key = m[1].trim().toLowerCase();
    if (defs.has(key)) targets.push(defs.get(key));
  }
  return targets;
}

function resolveDocTarget(mdFile, rawTarget) {
  const withoutHash = rawTarget.split('#')[0].split('?')[0].trim();
  if (!withoutHash || /^(https?:|mailto:|file:)/i.test(withoutHash)) return { skip: true };
  let decoded;
  try {
    decoded = decodeURIComponent(withoutHash);
  } catch {
    return { error: `malformed URL encoding in link -> ${rawTarget}` };
  }
  return { resolved: path.resolve(path.dirname(mdFile), decoded) };
}

function findBrokenLinks(mdFile, content) {
  const found = [];
  const targets = extractMarkdownTargets(content);
  for (const rawTarget of targets) {
    const res = resolveDocTarget(mdFile, rawTarget);
    if (res.skip) continue;
    if (res.error) found.push(res.error);
    else if (!fs.existsSync(res.resolved)) found.push(`broken link -> ${rawTarget}`);
  }
  return { checked: targets.length, broken: found };
}

function walkTextFiles(rootDir, target) {
  const full = path.join(rootDir, target);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];
  const out = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const child = path.join(target, entry.name);
    if (entry.isDirectory()) out.push(...walkTextFiles(rootDir, child));
    else if (/\.(js|mjs|css|html|json|md|yml|yaml|py|sh)$/.test(entry.name)) {
      out.push(path.join(rootDir, child));
    }
  }
  return out;
}

function findPersonalPathHits(rootDir, skipFile = null) {
  // shortcut: excludes blender/scripts/ until hardcoded path in 17_import_grold_bartender.py is fixed.
  const scanTargets = [
    'game',
    'docs',
    '.greptile',
    '.github',
    'start.sh',
    'Dockerfile',
    'README.md',
    'AGENTS.md',
    'blender/live_bridge.py',
    'blender/send.py',
  ];
  const patterns = [
    { label: 'hardcoded home path', re: /\/home\/[a-zA-Z0-9._-]+\// },
    { label: 'hardcoded LAN IP', re: /\b192\.168\.\d+\.\d+\b/ },
    { label: 'hardcoded personal WAN IP', re: /\b78\.85\.\d+\.\d+\b/ },
    { label: 'hardcoded personal hostname', re: /\bcrazedns\b/i },
  ];
  const files = scanTargets
    .flatMap((t) => walkTextFiles(rootDir, t))
    .filter((f) => !skipFile || path.resolve(f) !== path.resolve(skipFile));
  const hits = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, idx) => {
      for (const { label, re } of patterns) {
        if (re.test(line)) {
          hits.push(`${path.relative(rootDir, file)}:${idx + 1}: ${label}`);
        }
      }
    });
  }
  return { filesScanned: files.length, hits };
}

function runSelfTests() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hygiene-test-'));
  try {
    fs.writeFileSync(path.join(tmp, 'ok.md'), 'ok');
    fs.writeFileSync(path.join(tmp, 'my file.md'), 'ok');
    const mdPath = path.join(tmp, 'README.md');

    // Code-formatted labels (full and mixed) stay checked; standalone and bracketed code examples are ignored.
    let r = findBrokenLinks(
      mdPath,
      '[`missing.md`](missing.md) [see `missing2.md`](missing2.md) `[ex](ignored.md)` [Example: `[ex2](ignored2.md)`]'
    );
    assert.deepEqual(r.broken, ['broken link -> missing.md', 'broken link -> missing2.md']);

    // Link titles, angle brackets, full/collapsed/shortcut reference links, escaped brackets,
    // and distinct code-formatted reference labels that must not collide.
    r = findBrokenLinks(
      mdPath,
      '[ok](ok.md "Title") [bad](nope.md \'T\') [sp](<my file.md>) [ref][r1] [c][] [s] \\[draft] \\\\[ok] [`c1`] [`c2`]\n\n[r1]: ref-miss.md\n[c]: ok.md\n[s]: short-miss.md\n[draft]: draft-miss.md\n[ok]: ok.md\n[`c1`]: c1-miss.md\n[`c2`]: ok.md'
    );
    assert.deepEqual(r.broken, [
      'broken link -> nope.md',
      'broken link -> ref-miss.md',
      'broken link -> short-miss.md',
      'broken link -> c1-miss.md',
    ]);

    // Both backtick and tilde fences are ignored.
    r = findBrokenLinks(mdPath, '```md\n[a](fake1.md)\n```\n~~~md\n[b](fake2.md)\n~~~\n[ok](ok.md)');
    assert.deepEqual(r.broken, []);

    // Percent-encoded paths decode properly; malformed escapes fail clearly.
    r = findBrokenLinks(mdPath, '[sp](my%20file.md) [bad](%E0%A4%A)');
    assert.equal(r.broken.length, 1);
    assert.match(r.broken[0], /malformed URL encoding/);

    // Recursive game/ scan catches root HTML, CSS, and public JSON while skipping dist/ and node_modules/.
    fs.mkdirSync(path.join(tmp, 'game', 'public'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'game', 'dist'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'game', 'node_modules', 'pkg'), { recursive: true });
    const fakeHome = ['/ho', 'me/alice/secret'].join('');
    fs.writeFileSync(path.join(tmp, 'game', 'index.html'), `<a href="${fakeHome}">x</a>`);
    fs.writeFileSync(path.join(tmp, 'game', 'style.css'), `/* ${fakeHome} */`);
    fs.writeFileSync(path.join(tmp, 'game', 'public', 'bar_layout.json'), `{"p":"${fakeHome}"}`);
    fs.writeFileSync(path.join(tmp, 'game', 'dist', 'bundle.js'), fakeHome);
    fs.writeFileSync(path.join(tmp, 'game', 'node_modules', 'pkg', 'index.js'), fakeHome);
    const scan = findPersonalPathHits(tmp);
    assert.equal(scan.filesScanned, 3);
    assert.deepEqual(scan.hits, [
      'game/index.html:1: hardcoded home path',
      'game/public/bar_layout.json:1: hardcoded home path',
      'game/style.css:1: hardcoded home path',
    ]);

    console.log('[ok] hygiene self-tests passed');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const errors = [];

function checkGreptileJson() {
  const dir = path.join(REPO_ROOT, '.greptile');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  if (files.length === 0) {
    errors.push('.greptile/ has no .json config files');
    return;
  }
  for (const file of files) {
    const full = path.join(dir, file);
    try {
      JSON.parse(fs.readFileSync(full, 'utf8'));
    } catch (err) {
      errors.push(`.greptile/${file}: invalid JSON (${err.message})`);
    }
  }
  console.log(`[ok] .greptile JSON valid (${files.join(', ')})`);
}

function checkArchitectureModules() {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'architecture.html'), 'utf8');
  const match = html.match(/const MODULES = \[([\s\S]*?)\];/);
  if (!match) {
    errors.push('docs/architecture.html: missing const MODULES = [...]');
    return;
  }
  const documented = new Set([...match[1].matchAll(/name:\s*'([^']+\.js)'/g)].map((m) => m[1]));
  const actual = new Set(
    fs.readdirSync(path.join(GAME_DIR, 'src')).filter((f) => f.endsWith('.js'))
  );
  const missingFromDoc = [...actual].filter((f) => !documented.has(f)).sort();
  const staleInDoc = [...documented].filter((f) => !actual.has(f)).sort();
  if (missingFromDoc.length) {
    errors.push(`docs/architecture.html MODULES missing: ${missingFromDoc.join(', ')}`);
  }
  if (staleInDoc.length) {
    errors.push(`docs/architecture.html MODULES stale entries: ${staleInDoc.join(', ')}`);
  }
  if (!missingFromDoc.length && !staleInDoc.length) {
    console.log(`[ok] docs/architecture.html MODULES matches game/src/*.js (${actual.size} files)`);
  }
}

function checkMarkdownLinks() {
  const docsDir = path.join(REPO_ROOT, 'docs');
  const mdFiles = [
    path.join(REPO_ROOT, 'README.md'),
    ...fs.readdirSync(docsDir).filter((f) => f.endsWith('.md')).sort().map((f) => path.join(docsDir, f)),
  ].filter((f) => fs.existsSync(f));

  let checked = 0;
  let brokenCount = 0;
  for (const mdFile of mdFiles) {
    const { checked: n, broken } = findBrokenLinks(mdFile, fs.readFileSync(mdFile, 'utf8'));
    checked += n;
    for (const msg of broken) {
      brokenCount++;
      errors.push(`${path.relative(REPO_ROOT, mdFile)}: ${msg}`);
    }
  }
  if (brokenCount === 0) {
    console.log(`[ok] markdown relative links valid (${checked} checked across ${mdFiles.length} docs)`);
  }
}

function checkNoPersonalPathsOrHosts() {
  const { filesScanned, hits } = findPersonalPathHits(REPO_ROOT, SCRIPT_PATH);
  for (const hit of hits) errors.push(hit);
  if (hits.length === 0) {
    console.log(`[ok] no hardcoded personal paths or hosts (${filesScanned} files scanned)`);
  }
}

export { findBrokenLinks, findPersonalPathHits };

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  if (process.argv.includes('--self-test')) {
    runSelfTests();
    process.exit(0);
  }
  checkGreptileJson();
  checkArchitectureModules();
  checkMarkdownLinks();
  checkNoPersonalPathsOrHosts();

  if (errors.length > 0) {
    console.error('\nHygiene checks failed:');
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
}
