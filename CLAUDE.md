# ChakuMelo

着メロを作曲・試聴・書き出しするブラウザアプリ（Vite + React + TypeScript）。

## 最初に読むもの

- `docs/decisions.md`: 決定と理由
- `.worklog/` の最新分: 手元だけの作業記録（git 管理外、無い場合もある）

## 書き方

- 文書とコメントは日本語。太字記法は使わない。
- 整形は `.prettierrc.json` に従う: `npx prettier@3 --write src index.html vite.config.ts tsconfig.json`

## 確認

- `npm run build`（型チェックと本番ビルド）。自動テストは未整備。

## 構成

- `src/App.tsx`: 画面と状態
- `src/audio.ts`: 音符の再生と WAV 生成
- `src/clip.ts`: 音声ファイルの切り出し
- `src/m4r.ts`: FFmpeg WebAssembly による M4R / MP3 変換
- `src/midi.ts`: MIDI の読み書き
- `samples/`: 配布用サンプル
