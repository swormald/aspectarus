import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Publishes the manifest schema at /schema/v1/manifest.schema.json.
const schema = {
  name: 'manifest-schema',
  generateBundle() {
    const fileName = 'schema/v1/manifest.schema.json';
    const source = readFileSync(new URL(`../../libs/aspectarus-core/${fileName}`, import.meta.url), 'utf8');
    this.emitFile({ type: 'asset', fileName, source });
  },
};

export default defineConfig({ base: './', plugins: [schema] });
