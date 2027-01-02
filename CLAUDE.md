# ChakuMelo

着メロを作曲・試聴・書き出しするブラウザアプリ（Vite + React + TypeScript）。

## 最初に読むもの

- `docs/decisions.md`: 決定と理由
- `.worklog/` の最新分: 手元だけの作業記録（git 管理外、無い場合もある）

## 書き方

- 文書とコメントは日本語。太字記法は使わない。
- コメントには「なぜそうするか」を書く。
- 整形は `.prettierrc.json` に従う: `npx prettier@3 --write src tests index.html "*.config.ts" "*.json" .github`

## 確認

- `npm test`: 単体試験（CI でも実行）
- `npm run build`: 型の検査と本番ビルド（CI でも実行）
- `npm run e2e -- --trace off`: 本番ビルドを実際のブラウザで試す。画面・再生・書き出しに触れたら必ず動かす（CI には無い）
- 見た目を変えたら `docs/images/` の画像も撮り直す。

## 構成

- `src/App.tsx`: 画面の組み立てと、操作の受け口
- `src/components/`: 画面の部品
- `src/hooks/`: 状態と時間の流れ（履歴、自動保存、再生、書き出し、お知らせ、ピアノロールの送り）。「元に戻す」は、曲も切り出しも `useHistory` を使う
- `src/project.ts`: 曲のデータの決まりと検証。`src/songFile.ts` が JSON と MIDI を見分けて読む。画面に出す音符は `visibleNotes`、鳴らす音符と書き出す音符は `audibleNotes` を使う
- `src/audio.ts`、`src/clip.ts`: 波形を作る。試聴（`playback.ts`）と書き出し（`wav.ts` → `encode.ts`）は同じ波形を使う
- `src/recorder.ts`: マイクとライン入力。録音は `useClip` の `load` に渡し、音声ファイルと同じ道を通す
- `src/draft.ts`、`src/clipMemory.ts`: ブラウザに自動で残すもの（編集中の曲、切り出しの範囲）
- `src/style.css`: 色は `:root`、マスの寸法は `.roll-canvas` の `--cell` だけで決める
- `samples/`: ビルドに含めるサンプル。登録は `src/samples.ts`

## 守ること

- 利用者のデータを黙って消さない。隠すか、「元に戻す」で戻せるようにする。
- 押せないボタンは `disabled` にせず、`ActionButton` の `blocked` を使う。
- 画面の寸法を変えるときは、`tests/e2e/editor.spec.ts` の「押したマスに音符が入る」を PC と携帯の両方で通す。
- `@playwright/test` の版は固定。上げるときは試験用ブラウザも入れ直す。
