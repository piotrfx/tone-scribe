import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        analyze: resolve(__dirname, 'analyze.html'),
        songbook: resolve(__dirname, 'songbook.html'),
      },
    },
  },
});
