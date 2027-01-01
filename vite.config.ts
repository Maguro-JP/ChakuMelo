import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // 開発サーバーの事前まとめに入れると、変換用の Worker が見つからず、MP3 と M4R を作れない
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
  // 実ブラウザの試験は Playwright が受け持つ
  test: { dir: 'tests/unit' },
});
