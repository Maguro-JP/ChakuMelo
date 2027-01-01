import { describe, expect, it } from 'vitest';
import {
  clipLimits,
  clipSeconds,
  createClipSettings,
  moveEnd,
  moveStart,
  parseSeconds,
  renderClip,
  type ClipSettings,
} from '../../src/clip';

const RATE = 1000;
const source = (...channels: number[][]) => ({
  sampleRate: RATE,
  length: channels[0].length,
  duration: channels[0].length / RATE,
  numberOfChannels: channels.length,
  getChannelData: (index: number) => Float32Array.from(channels[index]),
});
const settings = (patch: Partial<ClipSettings> = {}): ClipSettings => ({
  start: 0,
  end: 1,
  endChosen: true,
  fadeIn: 0,
  fadeOut: 0,
  volume: 1,
  normalize: false,
  ...patch,
});
const flat = (level: number, length = RATE) => new Array<number>(length).fill(level);
const peak = (data: Float32Array) => Math.max(...data.map(Math.abs));

describe('renderClip', () => {
  it('選んだ範囲だけを切り出す', () => {
    const ramp = Array.from({ length: RATE }, (_, index) => index / RATE);
    const { channels } = renderClip(source(ramp), settings({ start: 0.25, end: 0.5 }));
    expect(channels[0]).toHaveLength(250);
    expect(channels[0][0]).toBeCloseTo(0.25);
  });

  it('自動でそろえたうえで、音量のつまみが効く', () => {
    const quiet = source(flat(0.5));
    const level = (volume: number) =>
      peak(renderClip(quiet, settings({ normalize: true, volume })).channels[0]);
    expect(level(1)).toBeCloseTo(1);
    expect(level(0.5)).toBeCloseTo(0.5);
    expect(level(2)).toBeCloseTo(1);
  });

  it('小さすぎる音源は4倍までしか上げない', () => {
    const { channels } = renderClip(source(flat(0.01)), settings({ normalize: true }));
    expect(peak(channels[0])).toBeCloseTo(0.04);
  });

  it('自動でそろえないときは、上限を超えた分だけ頭打ちにする', () => {
    const { channels } = renderClip(source(flat(0.8)), settings({ volume: 2 }));
    expect(peak(channels[0])).toBe(1);
  });

  it('始まりと終わりは無音から滑らかにつながる', () => {
    const { channels } = renderClip(source(flat(1)), settings({ fadeIn: 0.1, fadeOut: 0.2 }));
    const [data] = channels;
    expect(data[0]).toBe(0);
    expect(data[50]).toBeCloseTo(0.5);
    expect(data[500]).toBe(1);
    expect(data[data.length - 1]).toBe(0);
  });

  it('元の音源を書き換えない', () => {
    const original = Float32Array.from(flat(0.5));
    renderClip({ ...source(flat(0.5)), getChannelData: () => original }, settings({ volume: 0 }));
    expect(original[0]).toBe(0.5);
  });

  it('範囲が音源の外にあっても、壊れた長さにならない', () => {
    const { channels } = renderClip(source(flat(1)), settings({ start: 5, end: 9 }));
    expect(channels[0]).toHaveLength(1);
  });

  it('3チャンネル以上の音源は先頭の2つを使う', () => {
    const { channels } = renderClip(source(flat(0.1), flat(0.2), flat(0.3)), settings());
    expect(channels).toHaveLength(2);
  });
});

describe('切り出す範囲', () => {
  const DURATION = 200;

  it('計算の誤差で、40秒ちょうどが 40秒を超えたことにならない', () => {
    expect(64.04 - 24.04).toBeGreaterThan(40);
    expect(clipSeconds({ start: 24.04, end: 64.04 })).toBe(40);
  });

  it('書き出す長さも、表示した長さと1サンプルも違わない', () => {
    const sampleRate = 44_100;
    const silence = new Float32Array(sampleRate * 65);
    const long = {
      sampleRate,
      length: silence.length,
      duration: 65,
      numberOfChannels: 1,
      getChannelData: () => silence,
    };
    for (const start of [0.35, 7.01, 24.04]) {
      const { channels } = renderClip(long, settings({ start, end: start + 40 }));
      expect(channels[0]).toHaveLength(sampleRate * 40);
    }
  });

  const chosen = (start: number, end: number) => ({ start, end, endChosen: true });
  const automatic = (start: number, end: number) => ({ start, end, endChosen: false });

  it('読み込んだ直後は、はじめの 29秒を選ぶ。短い音声なら全体を選ぶ', () => {
    expect(createClipSettings(DURATION)).toMatchObject(automatic(0, 29));
    expect(createClipSettings(3)).toMatchObject(automatic(0, 3));
  });

  it('終了を自分で決めるまでは、開始を動かしても 29秒のまま', () => {
    const first = createClipSettings(DURATION);
    expect(moveStart(first, 14.5, DURATION)).toEqual(automatic(14.5, 43.5));
    expect(moveStart(moveStart(first, 90, DURATION), 2, DURATION)).toEqual(automatic(2, 31));
  });

  it('終了を自分で決めた後は、開始と終了を別々に動かせる', () => {
    expect(moveEnd(automatic(10, 39), 25, DURATION)).toEqual(chosen(10, 25));
    expect(moveStart(chosen(10, 30), 12.5, DURATION)).toEqual(chosen(12.5, 30));
  });

  it('片方を追い越したら、そこから 29秒を選び直す', () => {
    expect(moveStart(chosen(0, 29), 72, DURATION)).toEqual(automatic(72, 101));
    expect(moveEnd(chosen(72, 101), 50, DURATION)).toEqual(chosen(21, 50));
  });

  it('音声の端より外へは出ない', () => {
    expect(moveStart(chosen(0, 29), 190, DURATION)).toEqual(automatic(190, 200));
    expect(moveEnd(chosen(72, 101), 10, DURATION)).toEqual(chosen(0, 10));
    const last = moveStart(chosen(0, 200), 200, DURATION);
    expect(last.start).toBe(clipLimits(DURATION).latestStart);
    expect(last.end - last.start).toBeCloseTo(0.05);
    expect(moveEnd(chosen(0, 29), 0, DURATION)).toEqual(chosen(0, 0.05));
  });

  it('とても短い音声でも、範囲が逆にならない', () => {
    expect(clipLimits(0.02)).toEqual({ latestStart: 0, earliestEnd: 0.02 });
    expect(moveStart(chosen(0, 0.02), 0.01, 0.02)).toMatchObject({ start: 0, end: 0.02 });
    expect(moveEnd(chosen(0, 0.02), 0, 0.02)).toMatchObject({ start: 0, end: 0.02 });
  });
});

describe('parseSeconds', () => {
  it.each([
    ['72.5', 72.5],
    ['.5', 0.5],
    ['1:12', 72],
    ['1:12.5', 72.5],
    ['1:02:03', 3723],
    ['72秒', 72],
    ['1分', 60],
    ['1分5', 65],
    ['1分12.5秒', 72.5],
  ])('%s', (text, expected) => {
    expect(parseSeconds(text)).toBeCloseTo(expected);
  });

  it.each(['', '1:', ':30', '分', '1分半', '-3', '1e3', 'abc'])('読めないもの: 「%s」', (text) => {
    expect(parseSeconds(text)).toBeNaN();
  });
});
