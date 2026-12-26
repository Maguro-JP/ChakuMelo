# ChakuMelo

着メロを作曲・試聴・書き出しできるアプリケーションです。

## 現在の実装（Foundation）

- ピアノロールでのノート入力（クリックで追加）
- BPM・小節数の設定
- 音符の長さ・ベロシティ編集、削除
- Web Audio APIによるリアルタイム試聴
- OfflineAudioContextによるWAV書き出し
- JSON形式でのプロジェクト保存・読み込み
- Standard MIDI（SMF format 0/1）の読み込み・書き出し（単一トラックへ統合）

## 開発環境

- Node.js 20 以上
- npm

```bash
npm install
npm run dev
```

本番ビルド: `npm run build`

## ロードマップ

1. 編集操作（音符移動・複製・クオンタイズ・Undo/Redo）
2. 複数トラック、音色選択、ドラム・効果音
3. 音声ファイル読み込み・トリミング・フェード
4. 着信音向けフォーマットと端末別エクスポート
5. Windows向けデスクトップ配布、インストーラー、実機検証

現段階のWAVは単音色（Triangle）の試作音源です。端末への着信音設定や各OS向けの専用形式は今後の対応です。
