import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';

const EXTRA_HOSTS = (process.env.VITE_ALLOWED_HOSTS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const ALLOWED_HOSTS = [
  'localhost',
  '127.0.0.1',
  ...EXTRA_HOSTS,
];

function parsePort(raw, fallback) {
  const port = Number(raw);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : fallback;
}

export function parseBridgeUrl(raw, fallbackPort) {
  const value = String(raw ?? '').trim();
  if (!value) return `http://127.0.0.1:${fallbackPort}`;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid CLIAMP_BRIDGE_URL "${value}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported CLIAMP_BRIDGE_URL protocol "${parsed.protocol}" (expected http: or https:)`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('CLIAMP_BRIDGE_URL must not contain embedded credentials');
  }
  if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    throw new Error(`CLIAMP_BRIDGE_URL "${value}" must be an origin without path, query, or hash`);
  }
  return parsed.origin;
}

export function resolveAppVersion({
  env = process.env,
  runGit = () => execFileSync('git', ['describe', '--tags', '--always', '--dirty'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
} = {}) {
  const fromEnv = String(env?.APP_VERSION ?? '').trim();
  if (fromEnv) return fromEnv;
  try {
    const fromGit = String(runGit() ?? '').trim();
    if (fromGit) return fromGit;
  } catch {
    // No git metadata available (e.g. Docker build context without .git).
  }
  return 'dev';
}

const APP_VERSION = resolveAppVersion();
const CLIAMP_BRIDGE_PORT = parsePort(process.env.CLIAMP_BRIDGE_PORT, 5174);
const CLIAMP_BRIDGE_TARGET = parseBridgeUrl(process.env.CLIAMP_BRIDGE_URL, CLIAMP_BRIDGE_PORT);
const MP_PORT = parsePort(process.env.MP_PORT, 5175);

const CLIAMP_PROXY = {
  '/api/cliamp': {
    target: CLIAMP_BRIDGE_TARGET,
    changeOrigin: false,
  },
  '/api/mp': {
    target: `http://127.0.0.1:${MP_PORT}`,
    ws: true,
    changeOrigin: false,
  },
};

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'pinta-app-version-meta',
      transformIndexHtml() {
        return [
          {
            tag: 'meta',
            attrs: { name: 'app-version', content: APP_VERSION },
            injectTo: 'head',
          },
        ];
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    allowedHosts: ALLOWED_HOSTS,
    proxy: CLIAMP_PROXY,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ALLOWED_HOSTS,
    proxy: CLIAMP_PROXY,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 20 },
            { name: 'minigames', test: /src[\\/](minigames|karaoke|nardi|supra)\.js/, priority: 15 },
            { name: 'world', test: /src[\\/](boulevard|boulevard_street|bar_props|media_screens|npc_props|booth_seating|booth_tables|hightop_tables|bar_stools|hero_booth|atm)\.js/, priority: 12 },
            { name: 'social', test: /src[\\/](multiplayer|mp_social|progression|brawl|party_fx|touch_controls)\.js/, priority: 10 },
          ],
        },
      },
    },
  },
});
