import { describe, expect, it } from 'vitest';
import { createDemoProject, serializeProject } from '../../src/project';
import { readSong, SongFileError } from '../../src/songFile';
import { midi, off, on, QUARTER, tempo, track } from '../helpers/midi';

const toBuffer = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const BAR = QUARTER * 4;

describe('readSong', () => {
  it('保存した曲を、名前を変えた後でも開ける', () => {
    const project = createDemoProject();
    const { project: opened, message } = readSong(toBuffer(serializeProject(project)), 'a.txt');
    expect(opened).toEqual(project);
    expect(message).toBe('「新しい着メロ」を開きました。');
  });

  it('拡張子が違っていても、MIDI は中身で見分ける', () => {
    const data = midi([
      track([
        [0, ...on(72)],
        [QUARTER, ...off(72)],
      ]),
    ]);
    const { project, message } = readSong(data, '着信.v2.json');
    expect(project.notes).toHaveLength(1);
    expect(message).toBe('「着信.v2」を読み込みました。');
  });

  it('取り込めなかったものがあれば、黙って捨てずに伝える', () => {
    const data = midi([
      track([
        [0, ...tempo(120)],
        [0, ...on(72)],
        [QUARTER, ...off(72)],
        [0, ...tempo(60)],
        [BAR * 40, ...on(74)],
        [QUARTER, ...off(74)],
      ]),
    ]);
    const { message } = readSong(data, '長い曲.mid');
    expect(message).toContain('32小節より後ろの 1 音は入っていません');
    expect(message).toContain('始まりのテンポにそろえました');
  });

  it('扱えないテンポを直したら、そのことを伝える', () => {
    const data = midi([
      track([
        [0, ...tempo(300)],
        [0, ...on(72)],
        [QUARTER, ...off(72)],
      ]),
    ]);
    const { project, message } = readSong(data, '速い曲.mid');
    expect(project.bpm).toBe(240);
    expect(message).toContain('テンポ 300 は、扱える範囲（40〜240）の 240 にしました');
  });

  const drums = 9;
  it('打楽器を除いたことを伝える', () => {
    const data = midi([
      track([
        [0, ...on(36, 100, drums)],
        [0, ...on(72)],
        [QUARTER, ...off(72)],
      ]),
    ]);
    expect(readSong(data, '曲.mid').message).toContain('打楽器の 1 音は入っていません');
  });

  it.each([
    ['空のファイル', toBuffer(''), 'ChakuMelo で保存したファイル'],
    ['ほかの JSON', toBuffer('{"name":"x"}'), 'ChakuMelo で保存したファイル'],
    ['音符の無い MIDI', midi([track([[0, ...tempo(90)]])]), '音符が入っていない MIDI'],
    ['打楽器だけの MIDI', midi([track([[0, ...on(36, 100, drums)]])]), '打楽器だけの MIDI'],
    ['後ろから始まる MIDI', midi([track([[BAR * 40, ...on(72)]])]), '32小節より後ろから始まる'],
    ['途中で切れた MIDI', midi([track([[0, ...on(72)]])]).slice(0, 26), '壊れているか'],
  ])('開けない理由を伝える: %s', (_, data, reason) => {
    expect(() => readSong(data, 'x')).toThrow(SongFileError);
    expect(() => readSong(data, 'x')).toThrow(reason);
  });

  it('音声ファイルを選んだ人には、使える場所を案内する', () => {
    expect(() => readSong(toBuffer('ID3'), '着信音.MP3')).toThrow('「録音や音声ファイルから作る」');
  });
});
