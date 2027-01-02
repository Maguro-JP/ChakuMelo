/** 試験用の MIDI ファイルを組み立てる。時刻はすべて直前のイベントからの差 */
export type MidiEvent = [delta: number, ...bytes: number[]];
export const QUARTER = 480;

export const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
const uint32 = (n: number) => [n >>> 24, n >>> 16, n >>> 8, n].map((byte) => byte & 0xff);
const uint16 = (n: number) => [(n >>> 8) & 0xff, n & 0xff];
const delta = (value: number): number[] =>
  value < 0x80 ? [value] : [...delta(value >>> 7).map((byte) => byte | 0x80), value & 0x7f];
export const chunk = (name: string, bytes: number[]) => [
  ...ascii(name),
  ...uint32(bytes.length),
  ...bytes,
];

export const track = (events: MidiEvent[]) =>
  chunk('MTrk', [...events.flatMap(([d, ...bytes]) => [...delta(d), ...bytes]), 0, 0xff, 0x2f, 0]);
export const midi = (tracks: number[][], format = tracks.length > 1 ? 1 : 0) =>
  new Uint8Array([
    ...chunk('MThd', [...uint16(format), ...uint16(tracks.length), ...uint16(QUARTER)]),
    ...tracks.flat(),
  ]).buffer;

export const on = (pitch: number, velocity = 100, channel = 0) => [0x90 | channel, pitch, velocity];
export const off = (pitch: number, channel = 0) => [0x80 | channel, pitch, 0];
export const tempo = (bpm: number) => [0xff, 0x51, 3, ...uint32(Math.round(6e7 / bpm)).slice(1)];
