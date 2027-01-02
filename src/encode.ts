import { FFmpeg } from '@ffmpeg/ffmpeg';

/**
 * Vite は変換用の Worker を ES モジュールとして動かす。その場合、コアも ESM 版でないと読み込めない。
 * https://ffmpegwasm.netlify.app/docs/getting-started/usage
 */
const CORE_BASE_URL = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm';
/** ffmpeg-core.wasm の、圧縮を解いた大きさ。圧縮して届くので、応答からは全体の大きさが分からない */
const CORE_WASM_BYTES = 32_232_419;
/** この間、データが少しも届かなければ通信が止まったとみなす。遅いだけの回線は待つ */
const STALL_TIMEOUT_MS = 20_000;
/** Worker の読み込みに失敗すると応答が返らないため、待ち続けないように打ち切る */
const LOAD_TIMEOUT_MS = 60_000;

/**
 * チャンネルの数は指定しない。1つの音を2つに分けさせると、その分だけ小さい音になる。
 *
 * AAC の計算方法（aac_coder）は fast にする。既定の twoloop は、音の出だしに元には無い大きな山を作り、
 * 「プツッ」という雑音になる。fast は、このくらいのビットレートなら音質でも勝る。
 * https://ffmpeg.org/ffmpeg-codecs.html#aac
 */
const FORMATS = {
  mp3: { type: 'audio/mpeg', options: ['-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100'] },
  m4r: {
    type: 'audio/mp4',
    options: ['-c:a', 'aac', '-aac_coder', 'fast', '-b:a', '192k', '-f', 'ipod'],
  },
} as const;

export type EncodedFormat = keyof typeof FORMATS;
/** loaded は 0〜1 */
type OnLoading = (loaded: number) => void;

/** 同じエンジンで変換を続けると、MP3 では66回目に画面ごと落ちる。余裕を持って作り直す */
const MAX_RUNS = 30;

let encoder: Promise<FFmpeg> | null = null;
let runs = 0;

async function fetchBlob(
  url: string,
  type: string,
  onReceive: (bytes: number) => void = () => {},
): Promise<Blob> {
  const stalled = new AbortController();
  let timer = 0;
  const waitForMore = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => stalled.abort(), STALL_TIMEOUT_MS);
  };
  waitForMore();
  try {
    const response = await fetch(url, { signal: stalled.signal });
    if (!response.ok || !response.body) {
      throw new Error(`変換エンジンを取得できません: HTTP ${response.status}`);
    }
    const reader = response.body.getReader();
    const parts: BlobPart[] = [];
    let received = 0;
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      waitForMore();
      parts.push(read.value);
      received += read.value.length;
      onReceive(received);
    }
    return new Blob(parts, { type });
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadEncoder(onLoading: OnLoading): Promise<FFmpeg> {
  let lastPercent = 0;
  const onReceive = (bytes: number) => {
    const percent = Math.min(100, Math.floor((bytes / CORE_WASM_BYTES) * 100));
    // 届くたびに伝えると何百回にもなるので、見た目が変わるときだけにする
    if (percent === lastPercent) return;
    lastPercent = percent;
    onLoading(percent / 100);
  };
  onLoading(0);
  const parts = await Promise.all([
    fetchBlob(`${CORE_BASE_URL}/ffmpeg-core.js`, 'text/javascript'),
    fetchBlob(`${CORE_BASE_URL}/ffmpeg-core.wasm`, 'application/wasm', onReceive),
  ]);
  // 両方そろってから作る。片方だけ取れたときに、解放されない URL を残さないため
  const [coreURL, wasmURL] = parts.map((part) => URL.createObjectURL(part));
  const ffmpeg = new FFmpeg();
  try {
    await ffmpeg.load({ coreURL, wasmURL }, { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    return ffmpeg;
  } catch (error) {
    ffmpeg.terminate();
    throw error;
  } finally {
    URL.revokeObjectURL(coreURL);
    URL.revokeObjectURL(wasmURL);
  }
}

/** 一度読み込んだエンジンは使い回す。失敗したときは次の操作でやり直せるようにする */
function getEncoder(onLoading: OnLoading): Promise<FFmpeg> {
  encoder ??= loadEncoder(onLoading).catch((error: unknown) => {
    encoder = null;
    throw error;
  });
  return encoder;
}

export async function encodeAudio(
  wav: Blob,
  format: EncodedFormat,
  { onLoading, onEncoding }: { onLoading: OnLoading; onEncoding: () => void },
): Promise<Blob> {
  const ffmpeg = await getEncoder(onLoading);
  onEncoding();
  const input = 'input.wav';
  const output = `output.${format}`;
  const { type, options } = FORMATS[format];
  let usable = false;
  try {
    await ffmpeg.writeFile(input, new Uint8Array(await wav.arrayBuffer()));
    const exitCode = await ffmpeg.exec(['-i', input, '-vn', ...options, output]);
    if (exitCode !== 0) throw new Error(`${format} への変換に失敗しました: ${exitCode}`);
    const file = new Blob([await ffmpeg.readFile(output)], { type });
    usable = true;
    return file;
  } finally {
    runs += 1;
    if (usable && runs < MAX_RUNS) {
      for (const file of [input, output]) await ffmpeg.deleteFile(file).catch(() => false);
    } else {
      // 失敗したエンジンも使い回さない。次の変換で新しく読み込む
      ffmpeg.terminate();
      encoder = null;
      runs = 0;
    }
  }
}
