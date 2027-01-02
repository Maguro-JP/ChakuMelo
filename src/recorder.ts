/** 圧縮の雑音が聞こえない程度のビットレート（1秒あたりのデータの量） */
const AUDIO_BITS_PER_SECOND = 256_000;

export type AudioInput = {
  deviceId: string;
  stream: MediaStream;
  /** 直前の一瞬でいちばん大きい値。1 が上限 */
  peak: () => number;
  close: () => void;
};

let sessions = 0;
let typeBefore = 'auto';

/**
 * iPhone は、音を鳴らす用途だけを宣言していると録音できない。録音する間だけ両方を宣言する。
 * 入力を切り替える間は、前の要求と次の要求が重なることがあるので、最後の1つが終わるまで戻さない。
 * iOS Safari だけにある仕組みで、TypeScript の型にはまだ入っていない。
 */
function beginRecordingSession(): () => void {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (!audioSession) return () => {};
  if (sessions === 0) typeBefore = audioSession.type;
  sessions += 1;
  audioSession.type = 'play-and-record';
  return () => {
    sessions -= 1;
    if (sessions === 0) audioSession.type = typeBefore;
  };
}

/** https で開いていないと、ブラウザは録音の仕組みごと隠す */
export const canRecord = () =>
  Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

/** マイクやライン入力を使い始める。初めてのときは、ブラウザが利用者に許可を求める */
export async function openAudioInput(deviceId?: string): Promise<AudioInput> {
  // 途中で失敗したときも、使い始めたものを後ろから順にすべて片づける
  const cleanups = [beginRecordingSession()];
  const close = () => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: { ideal: 2 },
        // どれも通話向けの加工で、楽器やライン入力の音を削ったり、大きさを揺らしたりする
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    // 止めないと、ブラウザの「マイクを使用中」の印が消えない
    cleanups.push(() => stream.getTracks().forEach((track) => track.stop()));
    const context = new AudioContext();
    cleanups.push(() => void context.close());
    void context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    const wave = new Float32Array(analyser.fftSize);
    return {
      deviceId: stream.getAudioTracks()[0].getSettings().deviceId ?? '',
      stream,
      peak: () => {
        analyser.getFloatTimeDomainData(wave);
        return wave.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
      },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

/** 許可をもらうまで、ブラウザは番号も名前も空にして返す */
export async function listAudioInputs(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter(({ kind, deviceId }) => kind === 'audioinput' && deviceId !== '');
}

const extensionOf = (mimeType: string) => {
  if (mimeType.includes('mp4')) return 'm4a';
  return mimeType.includes('ogg') ? 'ogg' : 'webm';
};

const twoDigits = (value: number) => String(value).padStart(2, '0');

/** 「録音 2027-01-02 09-05-30.webm」。時刻は利用者の端末のもの */
export function recordingName(at: Date, mimeType: string): string {
  const date = [at.getFullYear(), twoDigits(at.getMonth() + 1), twoDigits(at.getDate())].join('-');
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map(twoDigits).join('-');
  return `録音 ${date} ${time}.${extensionOf(mimeType)}`;
}

/**
 * 録音を始め、止める関数を返す。
 * 機器が抜けて途中で終わったときも、そこまでの音を onFinish に渡す。
 */
export function startRecording(
  { stream }: AudioInput,
  onFinish: (file: File) => void,
): { stop: () => void; cancel: () => void } {
  const recorder = new MediaRecorder(stream, { audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
  const parts: Blob[] = [];
  const startedAt = new Date();
  recorder.ondataavailable = ({ data }) => parts.push(data);
  recorder.onstop = () => {
    const type = recorder.mimeType;
    onFinish(new File(parts, recordingName(startedAt, type), { type }));
  };
  recorder.start();
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop();
  };
  return {
    stop,
    cancel: () => {
      recorder.onstop = null;
      stop();
    },
  };
}

/** 使えなかった理由を、利用者が次にすることが分かる文にする */
export function inputErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') {
    return 'マイクを使う許可がありません。ブラウザか端末の設定で、このページにマイクを許可してください。';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'マイクやライン入力が見つかりません。機器をつないでから、もう一度お試しください。';
  }
  return 'マイクやライン入力を使えませんでした。ほかのアプリが使っていないか確かめてください。';
}
