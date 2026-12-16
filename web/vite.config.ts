import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Site de la ligue. En développement : « npm run dev:web » (le bot doit tourner sur le port 3000).
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/auth': 'http://localhost:3000',
      '/logos': 'http://localhost:3000',
      '/champions': 'http://localhost:3000'
    }
  }
});
