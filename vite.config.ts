import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base keeps the build working on GitHub Pages project sites
// (https://user.github.io/nilgoon/) and on a custom domain or any subfolder.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
