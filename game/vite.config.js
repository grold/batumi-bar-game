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

const CLIAMP_PROXY = {
  '/api/cliamp': {
    target: 'http://127.0.0.1:5174',
    changeOrigin: false,
  },
  '/api/mp': {
    target: 'http://127.0.0.1:5175',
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
