import { defineConfig } from 'vite';

export default defineConfig({
  // Gateway форвардит только порт 3000 и шлёт свой Host — разрешаем любой.
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
});
