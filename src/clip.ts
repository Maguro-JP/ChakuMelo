import type { Samples } from './types';

/** 小さな音源を持ち上げる限度。上げすぎると雑音まで大きくなる */
const MAX_BOOST = 4;
/** 切り出せるいちばん短い長さ */
const MIN_CLIP_SECONDS = 0.05;
/** 最初に選んでおく長さ。30秒未満なら、パソコンを使わずに iPhone の着信音に設定できる */
export const USUAL_CLIP_SECONDS = 29;

export type ClipRange = {
  start: number;
  end: number;
  /** 終了を自分で決めたか。決めるまでは、開始を動かすたびに、いつもの長さを選び直す */
  endChosen: boolean;
};

export type ClipSettings = ClipRange & {
  fadeIn: number;
  fadeOut: number;
  /** 1 が 100% */
  volume: number;
  /** いちばん大きいところが上限に届くようにそろえてから、volume をかける */
  normalize: boolean;
};

type ClipSource = Pick<
  AudioBuffer,
  'sampleRate' | 'length' | 'duration' | 'numberOfChannels' | 'getChannelData'
>;

export async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(await file.arrayBuffer());
  } finally {
    await context.close();
  }
}

/**
 * 画面に出すのと同じ、0.01秒単位の長さ。
 * 引き算のままだと 64.04 - 24.04 が 40.00000000000001 になり、「40.00秒」なのに
 * 40秒の上限を超えたことになる。
 */
export const clipSeconds = ({ start, end }: Pick<ClipRange, 'start' | 'end'>) =>
  Math.round((end - start) * 100) / 100;

/** 読み込んだ直後の設定 */
export const createClipSettings = (duration: number): ClipSettings => ({
  start: 0,
  end: Math.min(duration, USUAL_CLIP_SECONDS),
  endChosen: false,
  fadeIn: 0.05,
  fadeOut: 0.15,
  volume: 1,
  normalize: true,
});

/** 開始と終了を置ける限り。どこへ動かしても、いちばん短い長さは残る */
export const clipLimits = (duration: number) => ({
  latestStart: Math.max(0, duration - MIN_CLIP_SECONDS),
  earliestEnd: Math.min(duration, MIN_CLIP_SECONDS),
});

/** 開始を動かす。自分で決めた終了はそのままにし、追い越したら、いつもの長さを選び直す */
export function moveStart(range: ClipRange, value: number, duration: number): ClipRange {
  const start = Math.max(0, Math.min(value, clipLimits(duration).latestStart));
  const endChosen = range.endChosen && clipSeconds({ start, end: range.end }) >= MIN_CLIP_SECONDS;
  const end = endChosen ? range.end : Math.min(duration, start + USUAL_CLIP_SECONDS);
  return { start, end, endChosen };
}

/** 終了を動かす。開始を追い越したら、そこまでのいつもの長さを選び直す */
export function moveEnd(range: ClipRange, value: number, duration: number): ClipRange {
  const end = Math.min(duration, Math.max(value, clipLimits(duration).earliestEnd));
  const fits = clipSeconds({ start: range.start, end }) >= MIN_CLIP_SECONDS;
  const start = fits ? range.start : Math.max(0, end - USUAL_CLIP_SECONDS);
  return { start, end, endChosen: true };
}

/** 「72.5」のほか、「1:12.5」や「1分12.5秒」も秒として読む。読めなければ NaN */
export function parseSeconds(text: string): number {
  const parts = text.replace(/秒$/, '').replace(/分$/, ':0').replace('分', ':').split(':');
  if (!parts.every((part) => /^(\d+\.?\d*|\.\d+)$/.test(part))) return NaN;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

function peakOf(channels: readonly Float32Array[]): number {
  let peak = 0;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const size = Math.abs(channel[index]);
      if (size > peak) peak = size;
    }
  }
  return peak;
}

/** 選んだ範囲を、フェードと音量をかけた波形にする。試聴と書き出しの両方で使う */
export function renderClip(source: ClipSource, settings: ClipSettings): Samples {
  const { sampleRate } = source;
  const first = Math.min(source.length - 1, Math.round(settings.start * sampleRate));
  const frames = Math.max(
    1,
    Math.min(source.length - first, Math.round(clipSeconds(settings) * sampleRate)),
  );
  const channels = Array.from({ length: Math.min(2, source.numberOfChannels) }, (_, index) =>
    source.getChannelData(index).slice(first, first + frames),
  );

  const peak = peakOf(channels);
  const level =
    settings.normalize && peak > 0
      ? Math.min(1 / peak, MAX_BOOST) * Math.min(settings.volume, 1)
      : settings.volume;
  const fadeInFrames = Math.min(frames, Math.round(settings.fadeIn * sampleRate));
  const fadeOutFrames = Math.min(frames, Math.round(settings.fadeOut * sampleRate));

  for (const channel of channels) {
    for (let frame = 0; frame < frames; frame += 1) {
      // 何分もある音声でも画面が止まらないように、フェードの外では割り算をしない
      let gain = level;
      if (frame < fadeInFrames) gain = Math.min(gain, (level * frame) / fadeInFrames);
      const framesLeft = frames - 1 - frame;
      if (framesLeft < fadeOutFrames) gain = Math.min(gain, (level * framesLeft) / fadeOutFrames);
      channel[frame] = Math.max(-1, Math.min(1, channel[frame] * gain));
    }
  }
  return { channels, sampleRate };
}
