import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'precache-release-bundles',
    apply: 'build',
    generateBundle(_options, bundle) {
      const urls = Object.keys(bundle).filter(file => /\.(js|css)$/.test(file)).sort();
      const source = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source.replace('/* Vite bundles */ []', JSON.stringify(urls))
      });
    }
  }],
  resolve: {
    alias: {
      '@wardspire/core': path.resolve(__dirname, 'packages/wardspire-core/src/index.ts')
    }
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/examples/jsm/')) return 'three-addons';
          if (id.endsWith('/three/build/three.module.js')) return 'three-webgl';
          if (id.includes('/node_modules/three/')) return 'three';
        }
      }
    }
  }
});
