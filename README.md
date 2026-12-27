# ChakuMelo

着メロを作曲・試聴・書き出しできるアプリケーションです。

## 現在の実装（Foundation）

- ピアノロールでのノート入力（クリックで追加）
- BPM・1〜32小節の設定
- 49音域（C3〜C7）のピアノロール
- 音符の長さ・ベロシティ編集、削除
- Web Audio APIによるリアルタイム試聴
- OfflineAudioContextによるWAV書き出し
- JSON形式でのプロジェクト保存・読み込み
- Standard MIDI（SMF format 0/1）の読み込み・書き出し（単一トラックへ統合）
- 音声ファイル読み込み、開始・終了位置の指定、選択範囲の試聴、WAVトリミング書き出し
- 音声書き出し時のフェードイン／フェードアウト、音量調整、ピーク正規化
- 音符の音程・タイムライン位置の編集、音符複製
- JSON読込時のプロジェクト・音符データ検証
- iPhone向けM4R（AAC / MP4コンテナ）書き出し。初回のみFFmpeg WebAssemblyコアをネットワークから読み込みます
- 汎用PCM WAV書き出し（Android等で着信音に設定する場合の基本形式）
- MP3書き出し（MPEG-1 Layer III / 44.1 kHz / stereo / 192 kbps）
- 音符ごとの4種類の波形音色（Sine / Triangle / Square / Sawtooth）
- iPhone向け書き出しは40秒制限を事前チェック

## サンプルプロジェクト

オリジナル着信音のサンプルを公開しています。各JSONをダウンロードし、アプリ上部の「JSON読込」から読み込んで自由に編集できます。

- [Spark Pop — 明るく弾むポップ系 / 124 BPM](samples/spark-pop.json)
- [Retro Pulse — レトロゲーム風 / 138 BPM](samples/retro-pulse.json)
- [Soft Bell — やわらかな通知音 / 96 BPM](samples/soft-bell.json)
- [サンプル一覧・使い方・書き出し時の注意](samples/README.md)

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
3. 音声トリミングの波形表示、ループ試聴、書き出し前プレビュー
4. iPhoneへの転送・着信音設定手順の案内、Android実機での設定検証
5. Windows向けデスクトップ配布、インストーラー、実機検証

音色は音符単位で選択できます。M4RはFFmpeg WebAssemblyによるAACエンコードを利用し、初回変換時にインターネット接続が必要です。iPhoneへの転送・着信音設定はFinder / Appleデバイス等を利用して手動で行います。AndroidはWAVまたはMP3を保存後、端末のサウンド設定から着信音に指定できます（対応形式や設定手順は端末メーカー・OSにより異なります）。実機での着信音設定試験は未実施です。Windowsデスクトップ版は未対応です。
