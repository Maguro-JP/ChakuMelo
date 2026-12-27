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
- 音声ファイル読み込み、開始・終了位置の指定、選択範囲の試聴、WAVトリミング書き出し
- 音声書き出し時のフェードイン／フェードアウト、音量調整、ピーク正規化
- 音符の音程・タイムライン位置の編集、音符複製
- JSON読込時のプロジェクト・音符データ検証
- iPhone向けM4R（AAC / MP4コンテナ）書き出し。初回のみFFmpeg WebAssemblyコアをネットワークから読み込みます
- Android向けPCM WAV書き出し（端末の設定画面から着信音に指定）
- INFOBAR ZERO向けPCM WAV書き出し（44.1 kHz / 16-bit / stereo に統一）
- iPhone向け書き出しは40秒制限を事前チェック

## INFOBAR ZEROへの転送

INFOBAR ZERO用WAVは、音楽プレイヤーでの再生互換性を考慮して44.1 kHz・16-bit・ステレオPCMに統一します。書き出したファイルはUSB Type-CでPCから本体へ転送するか、対応するAndroid端末／Windows／MacからBluetoothで送ってください。USB接続時は本体の「設定 → 端末設定 → USB → USBの接続用途」で「ファイル転送」を選びます。

**注意:** INFOBAR ZEROでWAV再生できることは公開レビューで確認されていますが、任意の音源を電話の着信音に設定できることは確認できていません。この出力はまず本体のミュージックプレイヤーで再生するための音楽ファイルです。着信音への登録可否は実機で確認が必要です。iPhoneからINFOBAR ZEROへのBluetoothファイル転送はできないため、iPhoneを使う場合はPC経由など別の転送手段が必要です。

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

現段階の作曲音源は単音色（Triangle）です。INFOBAR ZERO向けのWAVは44.1 kHz / 16-bit / stereo PCMへ変換します。M4RはFFmpeg WebAssemblyによるAACエンコードを利用し、初回変換時にインターネット接続が必要です。iPhoneへの転送・着信音設定はFinder / Appleデバイス等を利用して手動で行います。AndroidはWAVを保存後、端末のサウンド設定から着信音に指定してください。実機での着信音設定試験は未実施です。Windowsデスクトップ版は未対応です。
