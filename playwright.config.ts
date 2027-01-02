import { defineConfig } from '@playwright/test';

const URL = 'http://localhost:4173';

/** 公開される形（本番ビルド）を、実際のブラウザで試す。手元専用で、CI では動かさない */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: URL,
    viewport: { width: 1280, height: 800 },
    // 画面がなめらかに動いている間は、測った場所と押す場所がずれる
    reducedMotion: 'reduce',
    // 文字コードの指定が無い Linux では、日本語のファイル名が「download」に置き換わる
    launchOptions: { env: { ...process.env, LANG: 'C.UTF-8' } },
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: URL,
    // 古いビルドを試さないように、毎回作り直す
    reuseExistingServer: false,
  },
});
