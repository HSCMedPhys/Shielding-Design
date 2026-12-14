import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` -> dist/index.html : one self-contained file that can be
// opened directly from disk (double-click), no server needed.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  base: './',
});
