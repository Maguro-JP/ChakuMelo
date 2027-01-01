import { nextPaint } from './nextPaint';
import type { Samples } from './types';

const START_DELAY_SECONDS = 0.05;

export type Playback = { stop: () => void; elapsedSeconds: () => number };

/**
 * iPhone の消音モードでも試聴できるようにする。
 * 指定しないと、Web Audio の音は効果音と同じ扱いになり、消音モードでは鳴らない。
 * iOS Safari 16.4 以降だけにある仕組みで、TypeScript の型にはまだ入っていない。
 * https://developer.mozilla.org/docs/Web/API/AudioSession/type
 */
function playInSilentMode(): void {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  // 録音の間に切り替えると、マイクが止まる
  if (audioSession && audioSession.type !== 'play-and-record') audioSession.type = 'playback';
}

/**
 * 波形を作って鳴らす。
 * iOS Safari は、利用者の操作の中で作った AudioContext しか鳴らさない。
 * そのため波形を待つ前に作っておく。
 */
export async function startPlayback(
  render: () => Samples | Promise<Samples>,
  onEnded: () => void,
): Promise<Playback> {
  playInSilentMode();
  const context = new AudioContext();
  const close = () => {
    if (context.state !== 'closed') void context.close();
  };
  void context.resume();
  try {
    await nextPaint();
    const { channels, sampleRate } = await render();
    const buffer = context.createBuffer(channels.length, channels[0].length, sampleRate);
    channels.forEach((channel, index) => buffer.copyToChannel(channel, index));
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = () => {
      close();
      onEnded();
    };
    const startedAt = context.currentTime + START_DELAY_SECONDS;
    source.start(startedAt);
    return {
      stop: () => {
        source.onended = null;
        close();
      },
      elapsedSeconds: () => Math.max(0, context.currentTime - startedAt),
    };
  } catch (error) {
    close();
    throw error;
  }
}
