import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const live = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url)));
const headers = Object.fromEntries(live.headers[0].headers.map((h) => [h.key, h.value]));

export default defineConfig({
  server: { port: 5183, strictPort: true },
  preview: { headers },
  build: {
    target: 'es2022',
    rollupOptions: { input: { main: 'index.html', admin: 'admin.html', notFound: '404.html' } },
  },
});
