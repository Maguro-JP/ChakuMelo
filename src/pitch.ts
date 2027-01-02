import type { Note } from './types';

const PITCH_NAMES = [
  'ド',
  'ド♯',
  'レ',
  'レ♯',
  'ミ',
  'ファ',
  'ファ♯',
  'ソ',
  'ソ♯',
  'ラ',
  'ラ♯',
  'シ',
];
const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);

/** ピアノロールに最初から出す範囲。C3〜C7 の49音 */
export const DEFAULT_LOW_PITCH = 48;
export const DEFAULT_HIGH_PITCH = 96;
const OCTAVE = 12;

export type PitchRange = { low: number; high: number };

export const pitchName = (pitch: number) =>
  `${PITCH_NAMES[pitch % OCTAVE]} ${Math.floor(pitch / OCTAVE) - 1}`;
export const isBlackKey = (pitch: number) => BLACK_KEYS.has(pitch % OCTAVE);
export const isOctaveStart = (pitch: number) => pitch % OCTAVE === 0;

/**
 * すべての音符が入る表示範囲。既定の範囲を外れた音符があれば、オクターブ単位で広げる。
 * 読み込んだ MIDI の低音などが画面の外に出て、直せなくなるのを防ぐ。
 */
export function pitchRangeOf(notes: readonly Pick<Note, 'pitch'>[]): PitchRange {
  let low = DEFAULT_LOW_PITCH;
  let high = DEFAULT_HIGH_PITCH;
  for (const { pitch } of notes) {
    low = Math.min(low, Math.floor(pitch / OCTAVE) * OCTAVE);
    high = Math.max(high, Math.min(127, Math.ceil(pitch / OCTAVE) * OCTAVE));
  }
  return { low, high };
}

export const pitchesFromHigh = ({ low, high }: PitchRange) =>
  Array.from({ length: high - low + 1 }, (_, index) => high - index);
