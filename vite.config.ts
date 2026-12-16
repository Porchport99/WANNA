import { existsSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const localPrediction = loadEnv(mode, process.cwd()).VITE_LOCAL_PREDICTION === 'true';
  const hasVision = [
    'pose_landmarker_full.task',
    'pose_landmarker_lite.task',
    'hand_landmarker.task',
    'wasm/vision_wasm_internal.wasm',
    'wasm/vision_wasm_internal.js',
  ].every((file) => existsSync('public/vision/' + file));
  const headers = {
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  };
  const proxy = localPrediction
    ? {
        '^/local-prediction/(health|predict)$': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/local-prediction/, ''),
        },
      }
    : undefined;
  return {
    plugins: [react(), tailwindcss()],
    define: { 'import.meta.env.WANNA_HAS_VISION': JSON.stringify(hasVision) },
    build: {
      target: 'es2022',
      rollupOptions: {
        output: {
          // Keep the original optional services out of the core UI chunk.
          manualChunks(id) {
            if (!id.includes('/node_modules/')) return;
            if (id.includes('/@firebase/webchannel-wrapper/')) return 'transport';
            if (id.includes('/@firebase/firestore/dist/common-')) return 'firestore-core';
            if (id.includes('/firebase/firestore/') || id.includes('/@firebase/firestore/'))
              return 'firestore';
            if (id.includes('/@firebase/') || id.includes('/firebase/')) return 'firebase';
            if (id.includes('/@mediapipe/')) return 'vision';
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/'))
              return 'react';
            if (id.includes('/framer-motion/') || id.includes('/motion')) return 'motion';
          },
        },
      },
    },
    server: { host: '127.0.0.1', port: 5173, strictPort: true, cors: false, headers, proxy },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true, cors: false, headers, proxy },
  };
});
