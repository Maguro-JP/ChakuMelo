import { describe, expect, it } from 'vitest';
import { createClipSettings } from '../../src/clip';
import { recallClip, rememberClip } from '../../src/clipMemory';
import { toFileName, withoutExtension } from '../../src/download';
import { loadDraft, saveDraft } from '../../src/draft';
import { pitchName, pitchRangeOf } from '../../src/pitch';
import { createDemoProject } from '../../src/project';
import { quoted } from '../../src/quoted';
import { SAMPLES } from '../../src/samples';
import { encodeWav } from '../../src/wav';

it.each([
  ['song.mp3', 'song'],
  ['song.v1.wav', 'song.v1'],
  ['着信 音.m4a', '着信 音'],
  ['noextension', 'noextension'],
  ['.hidden', '.hidden'],
])('拡張子を外す: %s → %s', (filename, expected) => {
  expect(withoutExtension(filename)).toBe(expected);
});

describe('曲名をファイル名にする', () => {
  it.each([
    ['そのまま使える名前', '朝の曲 1.2', '朝の曲 1.2'],
    ['OS が使えない文字', 'A/B: "朝"?', 'A_B_ _朝__'],
    ['改行', '1行目\n2行目', '1行目_2行目'],
    ['隠しファイルになる点と、前後の空白', ' ..曲. ', '曲'],
    ['空の名前', '', '代わり'],
    ['点だけの名前', '...', '代わり'],
  ])('%s', (_, name, expected) => {
    expect(toFileName(name, '代わり')).toBe(expected);
  });

  it('長すぎる名前は、絵文字を途中で割らずに切る', () => {
    expect(toFileName('🎵'.repeat(100), '')).toBe('🎵'.repeat(60));
  });
});

it('お知らせに入れる名前は、長ければ途中を省く。絵文字は割らない', () => {
  expect(quoted('朝の曲')).toBe('「朝の曲」');
  expect(quoted('あ'.repeat(30))).toBe(`「${'あ'.repeat(30)}」`);
  expect(quoted(`${'🎵'.repeat(100)}終わり.m4r`)).toBe(`「${'🎵'.repeat(21)}…🎵終わり.m4r」`);
});

/** ブラウザの保存領域の代わり */
const memory = (initial: string | null = null) => {
  let value = initial;
  const storage = {
    getItem: () => value,
    setItem: (_: string, next: string) => void (value = next),
  };
  return () => storage;
};
/** プライベートブラウズなどで、使えない保存領域 */
const blocked = () => {
  throw new Error('SecurityError');
};

describe('下書き', () => {
  const named = (name: string) => ({
    project: { ...createDemoProject(), name },
    edited: true,
    replaced: null,
  });

  it('前回の続きから始められる', () => {
    const places = [memory(), memory()];
    expect(saveDraft(named('続き'), places)).toBe(true);
    expect(loadDraft(places)).toEqual({ ...named('続き'), elsewhere: false });
  });

  it('差し替える前の曲も、一緒に残る', () => {
    const places = [memory(), memory()];
    const sample = { ...named('サンプル'), edited: false, replaced: named('自分の曲').project };
    saveDraft(sample, places);
    expect(loadDraft(places)).toEqual({ ...sample, elsewhere: false });
    // 前の曲だけが壊れていても、いまの曲は開く
    const broken = JSON.stringify({ ...named('いまの曲'), replaced: { name: 1 } });
    expect(loadDraft([memory(broken)])).toMatchObject(named('いまの曲'));
  });

  it('ほかのタブで別の曲を作っていても、自分のタブの続きを開く', () => {
    const [mine, other, shared] = [memory(), memory(), memory()];
    saveDraft(named('自分の曲'), [mine, shared]);
    saveDraft(named('別のタブの曲'), [other, shared]);
    // 閉じると別のタブの曲だけが残るので、それも伝える
    expect(loadDraft([mine, shared])).toEqual({ ...named('自分の曲'), elsewhere: true });
    // 新しく開いたタブは、最後に編集した曲から始める
    expect(loadDraft([memory(), shared])).toEqual({ ...named('別のタブの曲'), elsewhere: false });
  });

  it.each([
    ['下書きが無い', null],
    ['JSON として壊れている', '{'],
    ['中身が空', 'null'],
    ['曲として正しくない', '{"project":{"name":1}}'],
  ])('%s ときは null を返す', (_, text) => {
    expect(loadDraft([memory(text)])).toBeNull();
  });

  it('壊れた控えがあっても、次の置き場所から読む', () => {
    const places = [memory('{'), memory(JSON.stringify(named('残り')))];
    expect(loadDraft(places)).toEqual({ ...named('残り'), elsewhere: false });
  });

  it('保存領域が使えなくても落ちず、閉じた後に残るかどうかを返す', () => {
    expect(loadDraft([blocked, blocked])).toBeNull();
    expect(saveDraft(named(''), [blocked, blocked])).toBe(false);
    expect(saveDraft(named(''), [memory(), blocked])).toBe(false);
    expect(saveDraft(named(''), [blocked, memory()])).toBe(true);
  });
});

describe('音声の切り出しの続き', () => {
  const file = { name: '長い曲.mp3', size: 5000 };
  const settings = { ...createClipSettings(200), start: 72.5, end: 90, endChosen: true };

  it('同じファイルを選び直すと、前に選んだ範囲から始まる', () => {
    const storage = memory();
    expect(rememberClip(file, { ...settings, volume: 0.5 }, storage)).toBe(true);
    rememberClip(file, settings, storage);
    rememberClip({ ...file, size: 1 }, createClipSettings(5), storage);
    expect(recallClip(file, 200, storage)).toEqual(settings);
  });

  it('名前か大きさの違うファイルには使わない', () => {
    const storage = memory();
    rememberClip(file, settings, storage);
    expect(recallClip({ ...file, name: '別の曲.mp3' }, 200, storage)).toBeNull();
    expect(recallClip({ ...file, size: 5001 }, 200, storage)).toBeNull();
  });

  it('20個を超えたら、古いものから忘れる', () => {
    const storage = memory();
    for (let size = 1; size <= 21; size += 1) rememberClip({ ...file, size }, settings, storage);
    expect(recallClip({ ...file, size: 1 }, 200, storage)).toBeNull();
    expect(recallClip({ ...file, size: 2 }, 200, storage)).toEqual(settings);
  });

  it.each([
    ['音声の長さを超えている', { ...settings, end: 201 }],
    ['始まりと終わりが逆', { ...settings, start: 95 }],
    ['数でない', { ...settings, start: '0' }],
    ['マイナス', { ...settings, start: -1 }],
  ])('範囲が使えない（%s）ときは、はじめから', (_, broken) => {
    const text = JSON.stringify([null, { file: '5000:長い曲.mp3', settings: broken }]);
    expect(recallClip(file, 200, memory(text))).toBeNull();
  });

  it('保存領域が壊れていても、使えなくても落ちない', () => {
    for (const text of ['{', '{}', 'null']) expect(recallClip(file, 200, memory(text))).toBeNull();
    expect(recallClip(file, 200, blocked)).toBeNull();
    expect(rememberClip(file, settings, blocked)).toBe(false);
  });
});

describe('音程', () => {
  it('ドレミとオクターブで表す', () => {
    expect(pitchName(60)).toBe('ド 4');
    expect(pitchName(82)).toBe('ラ♯ 5');
  });

  it('既定の範囲を外れた音符があれば、見える範囲を広げる', () => {
    expect(pitchRangeOf([])).toEqual({ low: 48, high: 96 });
    expect(pitchRangeOf([{ pitch: 40 }, { pitch: 103 }])).toEqual({ low: 36, high: 108 });
    expect(pitchRangeOf([{ pitch: 0 }, { pitch: 127 }])).toEqual({ low: 0, high: 127 });
  });
});

it('同梱のサンプルは、すべて音符が小節の中に収まっている', () => {
  expect(SAMPLES.length).toBeGreaterThan(0);
  for (const { project } of SAMPLES) {
    expect(project.notes.length).toBeGreaterThan(0);
    for (const note of project.notes) {
      expect(note.step + note.length).toBeLessThanOrEqual(project.bars * 16);
    }
  }
});

it('WAV は、チャンネルを交互に並べた 16bit PCM になる', async () => {
  const wav = encodeWav({
    channels: [Float32Array.of(0, 1, -1), Float32Array.of(0.5, 2, -2)],
    sampleRate: 44_100,
  });
  const view = new DataView(await wav.arrayBuffer());
  expect(view.byteLength).toBe(44 + 12);
  expect(view.getUint16(22, true)).toBe(2);
  expect(view.getUint32(24, true)).toBe(44_100);
  expect(view.getUint32(40, true)).toBe(12);
  const samples = Array.from({ length: 6 }, (_, index) => view.getInt16(44 + index * 2, true));
  expect(samples).toEqual([0, 16384, 32767, 32767, -32768, -32768]);
});
