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

const CLIAMP_BRIDGE_PORT = parsePort(process.env.CLIAMP_BRIDGE_PORT, 5174);
const MP_PORT = parsePort(process.env.MP_PORT, 5175);

const CLIAMP_PROXY = {
  '/api/cliamp': {
    target: `http://127.0.0.1:${CLIAMP_BRIDGE_PORT}`,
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
  },
});
