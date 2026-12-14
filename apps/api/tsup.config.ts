import { defineConfig } from 'tsup';

// One file per entry; the shared workspace packages (TypeScript source) are bundled in.
export default defineConfig({
  entry: { main: 'src/main.ts', worker: 'src/worker.ts', migrate: 'src/db/migrate.ts' },
  format: 'esm',
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  clean: true,
  noExternal: [/^@receipts\//],
});
