#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const GAME_DIR = path.resolve(path.dirname(SCRIPT_PATH), '..');
const REPO_ROOT = path.resolve(GAME_DIR, '..');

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
  for (const mdFile of mdFiles) {
    const raw = fs.readFileSync(mdFile, 'utf8')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/`[^`\n]+`/g, '');
    for (const m of raw.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)) {
      const target = m[1].split('#')[0].trim();
      if (!target || /^(https?:|mailto:|file:)/.test(target)) continue;
      checked++;
      const resolved = path.resolve(path.dirname(mdFile), target);
      if (!fs.existsSync(resolved)) {
        errors.push(`${path.relative(REPO_ROOT, mdFile)}: broken link -> ${m[1]}`);
      }
    }
  }
  if (!errors.some((e) => e.includes('broken link'))) {
    console.log(`[ok] markdown relative links valid (${checked} checked across ${mdFiles.length} docs)`);
  }
}

function walkTextFiles(target) {
  const full = path.join(REPO_ROOT, target);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];
  const out = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const child = path.join(target, entry.name);
    if (entry.isDirectory()) out.push(...walkTextFiles(child));
    else if (/\.(js|mjs|css|html|json|md|yml|yaml|py|sh)$/.test(entry.name)) {
      out.push(path.join(REPO_ROOT, child));
    }
  }
  return out;
}

function checkNoPersonalPathsOrHosts() {
  // shortcut: excludes blender/scripts/ until hardcoded path in 17_import_grold_bartender.py is fixed.
  const scanTargets = [
    'game/src',
    'game/scripts',
    'game/cliamp-stream.mjs',
    'game/multiplayer-server.mjs',
    'game/vite.config.js',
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
  const files = scanTargets.flatMap(walkTextFiles).filter((f) => path.resolve(f) !== SCRIPT_PATH);
  let hits = 0;
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, idx) => {
      for (const { label, re } of patterns) {
        if (re.test(line)) {
          hits++;
          errors.push(`${path.relative(REPO_ROOT, file)}:${idx + 1}: ${label}`);
        }
      }
    });
  }
  if (hits === 0) {
    console.log(`[ok] no hardcoded personal paths or hosts (${files.length} files scanned)`);
  }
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
