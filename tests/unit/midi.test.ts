import { describe, expect, it } from 'vitest';
import { exportMidi, importMidi } from '../../src/midi';
import { createDemoProject, createEmptyProject, parseProject } from '../../src/project';
import type { Project } from '../../src/types';
import {
  ascii,
  chunk,
  midi,
  off,
  on,
  QUARTER,
  tempo,
  track,
  type MidiEvent,
} from '../helpers/midi';

const summary = (project: Project) => project.notes.map((n) => [n.pitch, n.step, n.length]);

describe('importMidi', () => {
  it('音源の初期化命令（SysEx）が入っていても、位置がずれない', () => {
    const gmReset = [0xf0, 5, 0x7e, 0x7f, 9, 1, 0xf7];
    const { project } = importMidi(
      midi([
        track([
          [0, ...gmReset],
          [0, ...on(72)],
          [QUARTER, ...off(72)],
          [0, ...on(76)],
          [QUARTER, ...off(76)],
        ]),
      ]),
      '曲',
    );
    expect(summary(project)).toEqual([
      [72, 0, 4],
      [76, 4, 4],
    ]);
    expect(project.bars).toBe(1);
  });

  it('曲が始まる時点のテンポを使い、途中の変更は知らせる', () => {
    const events: MidiEvent[] = [
      [0, ...tempo(100)],
      [0, ...tempo(124)],
      [0, ...on(72)],
      [QUARTER, ...off(72)],
      [QUARTER, ...tempo(40)],
    ];
    const result = importMidi(midi([track(events)]), '曲');
    expect(result.project.bpm).toBe(124);
    expect(result.ignoredTempoChange).toBe(true);
    expect(importMidi(midi([track(events.slice(0, 4))]), '曲').ignoredTempoChange).toBe(false);
  });

  it('テンポの指定が無ければ 120 にする', () => {
    const events: MidiEvent[] = [
      [0, ...on(72)],
      [QUARTER, ...off(72)],
    ];
    expect(importMidi(midi([track(events)]), '曲').project.bpm).toBe(120);
  });

  it('省略された状態バイトと、強さ 0 の「鳴らす」を「止める」として読む', () => {
    const events: MidiEvent[] = [
      [0, ...on(72)],
      [QUARTER, 72, 0],
      [0, 0xff, 0x01, 2, 65, 66],
      [0, 74, 100],
      [QUARTER, 74, 0],
    ];
    expect(summary(importMidi(midi([track(events)]), '曲').project)).toEqual([
      [72, 0, 4],
      [74, 4, 4],
    ]);
  });

  it('複数トラックを1つにまとめる', () => {
    const { project } = importMidi(
      midi([
        track([[0, ...tempo(90)]]),
        track([
          [0, ...on(72)],
          [QUARTER, ...off(72)],
        ]),
        track([
          [QUARTER, ...on(48, 100, 1)],
          [QUARTER, ...off(48, 1)],
        ]),
      ]),
      '曲',
    );
    expect(project.bpm).toBe(90);
    expect(summary(project)).toEqual([
      [72, 0, 4],
      [48, 4, 4],
    ]);
  });

  it('止める前に同じ音が鳴ったら、前の音をそこで終える', () => {
    const events: MidiEvent[] = [
      [0, ...on(72)],
      [QUARTER, ...on(72)],
      [QUARTER, ...off(72)],
    ];
    expect(summary(importMidi(midi([track(events)]), '曲').project)).toEqual([
      [72, 0, 4],
      [72, 4, 4],
    ]);
  });

  it('前の音のための「止める」が後から届いても、次の音を途中で切らない', () => {
    const events: MidiEvent[] = [
      [0, ...on(72)],
      [QUARTER, ...on(72)],
      [QUARTER / 4, ...off(72)],
      [QUARTER, ...off(72)],
    ];
    expect(summary(importMidi(midi([track(events)]), '曲').project)).toEqual([
      [72, 0, 4],
      [72, 4, 5],
    ]);
  });

  it('打楽器は音階として読み込まず、数だけを知らせる', () => {
    const drums = 9;
    const result = importMidi(
      midi([
        track([
          [0, ...on(36, 100, drums)],
          [0, ...on(72)],
          [QUARTER, ...off(36, drums)],
          [0, ...off(72)],
        ]),
      ]),
      '曲',
    );
    expect(summary(result.project)).toEqual([[72, 0, 4]]);
    expect(result.drumNotes).toBe(1);
  });

  it('複数のトラックが同じ旋律を重ねていても、音符は1つにまとめる', () => {
    const melody = (length: number) =>
      track([
        [0, ...on(72)],
        [length, ...off(72)],
      ]);
    const { project } = importMidi(midi([melody(QUARTER), melody(QUARTER * 2)]), '曲');
    expect(summary(project)).toEqual([[72, 0, 8]]);
  });

  it('決まりから外れた強さが入っていても、保存して開ける曲にする', () => {
    const events: MidiEvent[] = [
      [0, ...on(72, 200)],
      [QUARTER, ...off(72)],
    ];
    const { project } = importMidi(midi([track(events)]), '曲');
    expect(project.notes[0].velocity).toBe(1);
    expect(() => parseProject(project)).not.toThrow();
  });

  it('知らない種類のかたまりは読み飛ばす', () => {
    const file = midi([
      track([
        [0, ...on(72)],
        [QUARTER, ...off(72)],
      ]),
    ]);
    const bytes = [...new Uint8Array(file)];
    const withUnknown = new Uint8Array([
      ...bytes.slice(0, 14),
      ...chunk('XFIH', [1, 2, 3]),
      ...bytes.slice(14),
    ]);
    expect(summary(importMidi(withUnknown.buffer, '曲').project)).toEqual([[72, 0, 4]]);
  });

  it('32小節を超えた音符の数を知らせ、開き直せる曲にする', () => {
    const bar = QUARTER * 4;
    const result = importMidi(
      midi([
        track([
          [bar * 31, ...on(72)],
          [bar * 3, ...off(72)],
          [0, ...on(74)],
          [QUARTER, ...off(74)],
        ]),
      ]),
      '曲',
    );
    expect(result.droppedNotes).toBe(1);
    expect(summary(result.project)).toEqual([[72, 496, 16]]);
    expect(() => parseProject(result.project)).not.toThrow();
  });

  it.each([
    ['空のファイル', new ArrayBuffer(0)],
    ['MIDI ではないファイル', new Uint8Array(ascii('{"name":"x"}......')).buffer],
    [
      '途中で切れたファイル',
      midi([
        track([
          [0, ...on(72)],
          [QUARTER, ...off(72)],
        ]),
      ]).slice(0, 26),
    ],
    ['扱えない形式 2', midi([track([])], 2)],
  ])('%s は受け付けない', (_, buffer) => {
    expect(() => importMidi(buffer, '曲')).toThrow();
  });
});

describe('exportMidi', () => {
  const reimport = async (project: Project) =>
    importMidi(await exportMidi(project).arrayBuffer(), project.name).project;

  it('書き出して読み直すと、同じ曲に戻る', async () => {
    const demo = createDemoProject();
    const result = await reimport({ ...demo, bpm: 138 });
    expect(result.bpm).toBe(138);
    expect(summary(result)).toEqual(summary(demo));
  });

  it('画面に出ていない音符は書き出さない', async () => {
    const [first] = createDemoProject().notes;
    const project = { ...createEmptyProject(), bars: 1, notes: [first, { ...first, step: 20 }] };
    expect(summary(await reimport(project))).toEqual([[72, 0, 2]]);
  });

  it('同じ高さの音が重なっても、後の音が途中で止まらない', async () => {
    const [first] = createDemoProject().notes;
    const project = {
      ...createEmptyProject(),
      notes: [
        { ...first, step: 0, length: 8 },
        { ...first, step: 4, length: 8 },
      ],
    };
    expect(summary(await reimport(project))).toEqual([
      [72, 0, 4],
      [72, 4, 8],
    ]);
  });

  it('同時に始まる同じ高さの音があっても、長いほうが縮まない', async () => {
    const [first] = createDemoProject().notes;
    const notes = [
      { ...first, length: 8 },
      { ...first, length: 2 },
    ];
    expect(summary(await reimport({ ...createEmptyProject(), notes }))).toEqual([[72, 0, 8]]);
  });
});
