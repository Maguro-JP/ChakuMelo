import { describe, expect, it } from 'vitest';
import { inputErrorMessage, recordingName } from '../../src/recorder';

describe('recordingName', () => {
  const at = new Date(2027, 0, 2, 9, 5, 30);
  it.each([
    ['audio/webm;codecs=opus', 'webm'],
    ['audio/mp4', 'm4a'],
    ['audio/ogg; codecs=opus', 'ogg'],
  ])('%s の録音を、選び直せる拡張子の名前にする', (mimeType, extension) => {
    expect(recordingName(at, mimeType)).toBe(`録音 2027-01-02 09-05-30.${extension}`);
  });
});

describe('inputErrorMessage', () => {
  it.each([
    ['NotAllowedError', '許可がありません'],
    ['NotFoundError', '見つかりません'],
    ['OverconstrainedError', '見つかりません'],
    ['NotReadableError', 'ほかのアプリ'],
  ])('%s のとき、次にすることを伝える', (name, text) => {
    expect(inputErrorMessage(new DOMException('', name))).toContain(text);
  });
});
