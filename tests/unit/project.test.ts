import { describe, expect, it } from 'vitest';
import {
  audibleNotes,
  createDemoProject,
  createEmptyProject,
  createNoteId,
  freeStepsAt,
  parseProject,
  projectSeconds,
  serializeProject,
  visibleNotes,
  waveformNear,
} from '../../src/project';
import type { Note, Project } from '../../src/types';

const note = (patch: Partial<Note> = {}): Note => ({
  id: 'a',
  pitch: 72,
  step: 0,
  length: 2,
  velocity: 0.8,
  ...patch,
});
const project = (patch: Partial<Project> = {}): Project => ({ ...createEmptyProject(), ...patch });
const reopen = (value: Project) => parseProject(JSON.parse(serializeProject(value)));

describe('保存したプロジェクトは必ず開ける', () => {
  it.each([
    ['最初の曲', createDemoProject()],
    ['音符が無い曲', project()],
    ['3小節の曲', project({ bars: 3, notes: [note({ step: 40 })] })],
    ['小節を縮めて、音符が外に出ている曲', project({ bars: 1, notes: [note({ step: 20 })] })],
    ['4小節より長い音符がある曲', project({ bars: 8, notes: [note({ length: 100 })] })],
    ['いちばん長い曲', project({ bars: 32, notes: [note({ step: 511, length: 1 })] })],
    ['曲名が空の曲', project({ name: '' })],
  ])('%s', (_, value) => {
    expect(reopen(value)).toEqual(value);
  });
});

describe('正しくないデータは受け付けない', () => {
  it.each([
    ['null', null],
    ['配列', []],
    ['テンポが範囲外', { ...project(), bpm: 0 }],
    ['テンポが数でない', { ...project(), bpm: '120' }],
    ['小節が 33', { ...project(), bars: 33 }],
    ['小節が小数', { ...project(), bars: 1.5 }],
    ['音程が範囲外', project({ notes: [note({ pitch: 128 })] })],
    ['位置が負', project({ notes: [note({ step: -1 })] })],
    ['長さが 0', project({ notes: [note({ length: 0 })] })],
    ['強さが NaN', project({ notes: [note({ velocity: Number.NaN })] })],
    ['知らない音色', { ...project(), notes: [{ ...note(), waveform: 'noise' }] }],
    ['音符が null', { ...project(), notes: [null] }],
  ])('%s', (_, value) => {
    expect(() => parseProject(value)).toThrow();
  });

  it('余分な項目は取り込まない', () => {
    const parsed = parseProject({ ...project({ notes: [note()] }), extra: 1 });
    expect(parsed).not.toHaveProperty('extra');
  });

  it('同じ id の音符には新しい id を振る', () => {
    const ids = parseProject(project({ notes: [note(), note({ step: 4 })] })).notes.map(
      (n) => n.id,
    );
    expect(new Set(ids).size).toBe(2);
  });
});

describe('visibleNotes', () => {
  it('小節の外の音符は出さず、小節を戻すと元に戻る', () => {
    const original = project({ bars: 2, notes: [note(), note({ id: 'b', step: 20 })] });
    const shortened = { ...original, bars: 1 };
    expect(visibleNotes(shortened).map((n) => n.id)).toEqual(['a']);
    expect(visibleNotes({ ...shortened, bars: 2 })).toEqual(original.notes);
  });

  it('終端をまたぐ音符は終端で切る', () => {
    const [clipped] = visibleNotes(project({ bars: 1, notes: [note({ step: 14, length: 8 })] }));
    expect(clipped.length).toBe(2);
  });
});

describe('audibleNotes', () => {
  const heard = (...notes: Partial<Note>[]) =>
    audibleNotes(project({ notes: notes.map((patch, i) => note({ id: `${i}`, ...patch })) })).map(
      (n) => [n.id, n.pitch, n.step, n.length],
    );

  it('重ならない音符と、高さの違う音符は、そのまま鳴らす', () => {
    expect(heard({ step: 4 }, { step: 2 }, { pitch: 60, step: 3 })).toEqual([
      ['2', 60, 3, 2],
      ['1', 72, 2, 2],
      ['0', 72, 4, 2],
    ]);
  });

  it('同じ高さで重なった音は、後の音が始まるところで引き継ぐ', () => {
    expect(heard({ length: 8 }, { step: 4, length: 8 })).toEqual([
      ['0', 72, 0, 4],
      ['1', 72, 4, 8],
    ]);
  });

  it('長い音の途中にある短い音も、長い音の終わりまで鳴らす', () => {
    expect(heard({ length: 12 }, { step: 4, length: 2 }, { step: 8, length: 1 })).toEqual([
      ['0', 72, 0, 4],
      ['1', 72, 4, 4],
      ['2', 72, 8, 4],
    ]);
  });

  it('同時に始まる同じ高さの音は、いちばん長い1つだけを鳴らす', () => {
    expect(heard({ length: 8 }, { length: 2 }, { length: 4 })).toEqual([['0', 72, 0, 8]]);
  });
});

describe('freeStepsAt', () => {
  const notes = [note({ step: 4, length: 4 }), note({ id: 'b', pitch: 60, step: 9 })];
  it.each([
    ['次の音符まで', { pitch: 72, step: 1 }, 3],
    ['ほかの高さの音符は関係ない', { pitch: 72, step: 8 }, 24],
    ['音符の上', { pitch: 72, step: 7 }, 0],
    ['曲の終わりまで', { pitch: 64, step: 31 }, 1],
    ['曲の外', { pitch: 64, step: 32 }, 0],
  ])('%s', (_, cell, expected) => {
    expect(freeStepsAt(notes, cell, 32)).toBe(expected);
  });
});

it('足した音は、いちばん近くの音符と同じ音色になる', () => {
  const notes = [
    note({ step: 0, length: 4, waveform: 'square' }),
    note({ id: 'b', step: 20, waveform: 'sine' }),
  ];
  expect(waveformNear(notes, { pitch: 72, step: 5 })).toBe('square');
  expect(waveformNear(notes, { pitch: 74, step: 18 })).toBe('sine');
  expect(waveformNear([], { pitch: 72, step: 0 })).toBe('triangle');
  expect(waveformNear([note()], { pitch: 72, step: 0 })).toBe('triangle');
});

it('曲の長さを秒で返す', () => {
  expect(projectSeconds({ bars: 2, bpm: 120 })).toBeCloseTo(4);
  expect(projectSeconds({ bars: 16, bpm: 96 })).toBeCloseTo(40);
});

it('音符の id は、randomUUID が使えない http の接続でも作れて重ならない', () => {
  const original = crypto.randomUUID;
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    expect(new Set(Array.from({ length: 1000 }, createNoteId)).size).toBe(1000);
  } finally {
    Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
  }
});
