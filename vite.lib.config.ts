import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    outDir: 'dist/testify/lib',
    emptyOutDir: false,
    sourcemap: true,
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/lib.ts'),
        internals: resolve(import.meta.dirname, 'src/internals.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: [
        'fs',
        'path',
        'url',
        'module',
        'util',
        'os',
        'child_process',
        'ink',
        'react',
      ],
    },
  },
});
