import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained index.html (no external files) for hosting the game as a single page.
export default defineConfig({ plugins: [react(), viteSingleFile()], build: { outDir: 'dist-single' } });
