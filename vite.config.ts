import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // 開発サーバーの事前まとめに入れると、変換用の Worker が見つからず、MP3 と M4R を作れない
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
});
