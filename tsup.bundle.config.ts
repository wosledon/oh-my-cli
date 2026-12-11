import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.ts'],
  // SEA preserves the ESM bundle instead of applying pkg's ESM-to-CJS transform.
  format: ['esm'],
  target: 'node22',
  outDir: 'dist-bundle',
  outExtension: () => ({ js: '.js' }),
  // Bundled CommonJS dependencies still use dynamic require for Node built-ins.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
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
