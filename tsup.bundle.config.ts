import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.ts'],
  format: ['esm'],
  target: 'node22',
  outDir: 'dist-bundle',
  outExtension: () => ({ js: '.js' }),
  noExternal: [
    'commander',
    /^ink/,
    'jsonc-parser',
    /^react/,
    'smol-toml',
    'zod',
  ],
  sourcemap: false,
  splitting: false,
  clean: true,
});
