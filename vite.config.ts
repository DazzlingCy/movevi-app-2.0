import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import { communityPlugin } from './src/server/communityPlugin';
import { mileageTeamsPlugin } from './src/server/mileageTeamsPlugin';
import { imageCacheVersion } from './scripts/image-cache-version';

export default defineConfig(({mode,command}) => {
  const env = loadEnv(mode, '.', '');
  const appVersion = process.env.GITHUB_SHA || `local-${Date.now()}`;
  const mediaVersion = command === 'build' ? imageCacheVersion(path.resolve(__dirname, 'public')) : appVersion;

  return {
    base: './', // 设为相对路径，方便 GitHub Pages 部署或本地预览
    plugins: [
      react(),
      tailwindcss(),
      communityPlugin(),
      mileageTeamsPlugin(),
      {
        name: 'emit-app-version',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify({version: appVersion}),
          });
        },
      },
    ],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY || ''),
      __APP_VERSION__: JSON.stringify(appVersion),
      __IMAGE_CACHE_VERSION__: JSON.stringify(mediaVersion),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
