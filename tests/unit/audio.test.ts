import { describe, expect, it } from 'vitest';
import { evenOutLevel } from '../../src/audio';

const RATE = 44_100;
const sine = (level: number) =>
  Float32Array.from({ length: RATE }, (_, i) => level * Math.sin((2 * Math.PI * 440 * i) / RATE));
const square = (level: number) =>
  Float32Array.from({ length: RATE }, (_, i) => (i % 100 < 50 ? level : -level));
const rms = (data: Float32Array) =>
  Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
const evened = (data: Float32Array) => {
  evenOutLevel(data);
  return data;
};

describe('evenOutLevel', () => {
  it('音色や元の大きさが違っても、同じ大きさにそろう', () => {
    expect(rms(evened(sine(0.1)))).toBeCloseTo(0.2, 2);
    expect(rms(evened(square(0.1)))).toBeCloseTo(0.2, 2);
    expect(rms(evened(square(0.9)))).toBeCloseTo(0.2, 2);
  });

  it('休符が多い曲でも、鳴っている部分の大きさは変わらない', () => {
    const sparse = new Float32Array(RATE * 10);
    sparse.set(square(0.1));
    expect(evened(sparse)[0]).toBeCloseTo(0.2, 2);
  });

  it('一瞬だけ大きい音があっても、割れる大きさにはしない', () => {
    const data = sine(0.01);
    data[100] = 0.5;
    expect(Math.max(...evened(data))).toBeLessThanOrEqual(0.92 + 1e-6);
  });

  it('無音はそのまま返す', () => {
    expect(evened(new Float32Array(10)).every((value) => value === 0)).toBe(true);
  });
});
