import { pitchName } from './pitch';
import type { Note, Project, Waveform } from './types';

export const STEPS_PER_BAR = 16;
export const MAX_BARS = 32;
export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const DEFAULT_WAVEFORM: Waveform = 'triangle';

const MAX_STEPS = MAX_BARS * STEPS_PER_BAR;
const WAVEFORMS: readonly unknown[] = [
  'sine',
  'triangle',
  'square',
  'sawtooth',
] satisfies Waveform[];

export const totalSteps = (project: Pick<Project, 'bars'>) => project.bars * STEPS_PER_BAR;
export const secondsPerStep = (bpm: number) => 60 / bpm / 4;
export const projectSeconds = (project: Pick<Project, 'bars' | 'bpm'>) =>
  totalSteps(project) * secondsPerStep(project.bpm);
export const stepName = (step: number) =>
  `${Math.floor(step / STEPS_PER_BAR) + 1}小節目の${(step % STEPS_PER_BAR) + 1}マス目`;

/** ピアノロールのマス。音符の始まりを指すときにも使う */
export type Cell = Pick<Note, 'pitch' | 'step'>;

export const cellName = ({ pitch, step }: Cell) => `${pitchName(pitch)}、${stepName(step)}`;
export const covers = (note: Note, { pitch, step }: Cell) =>
  note.pitch === pitch && note.step <= step && step < note.step + note.length;

/**
 * crypto.randomUUID は https か localhost でしか使えず、LAN の IP で開いた端末では落ちる。
 * どの開き方でも使える getRandomValues で作る。
 */
export function createNoteId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export const createEmptyProject = (): Project => ({
  name: '新しい着メロ',
  bpm: 120,
  bars: 2,
  notes: [],
});

/** 初めて開いた人が、すぐ試聴できるようにするための短い曲 */
export const createDemoProject = (): Project => ({
  ...createEmptyProject(),
  notes: [
    { id: 'n1', pitch: 72, step: 0, length: 2, velocity: 0.8 },
    { id: 'n2', pitch: 76, step: 2, length: 2, velocity: 0.8 },
    { id: 'n3', pitch: 79, step: 4, length: 2, velocity: 0.8 },
    { id: 'n4', pitch: 84, step: 6, length: 4, velocity: 0.8 },
    { id: 'n5', pitch: 79, step: 10, length: 2, velocity: 0.8 },
    { id: 'n6', pitch: 76, step: 12, length: 2, velocity: 0.8 },
  ],
});

/**
 * 画面に出す音符。小節の外にあるものは除き、終端をまたぐものは終端で切る。
 * 小節を縮めても project.notes からは消さない。戻せば音符も戻る。
 */
export function visibleNotes(project: Project): Note[] {
  const end = totalSteps(project);
  return project.notes
    .filter((note) => note.step < end)
    .map((note) => (note.step + note.length > end ? { ...note, length: end - note.step } : note));
}

/**
 * 実際に鳴らす音符。試聴も、どの形式の書き出しも、必ずこの結果を使う。
 *
 * 同じ高さの音をそのまま重ねると、そこだけ音が大きくなる。MIDI では、先の音の終わりが後の音まで
 * 止めてしまう。そこで、重なったところは後の音が引き継ぎ、いつも1つの音として鳴らす。
 */
export function audibleNotes(project: Project): Note[] {
  const sorted = visibleNotes(project).sort(
    (a, b) => a.pitch - b.pitch || a.step - b.step || a.length - b.length,
  );
  const audible: Note[] = [];
  for (const note of sorted) {
    const previous = audible.at(-1);
    const previousEnd = previous?.pitch === note.pitch ? previous.step + previous.length : 0;
    if (!previous || previousEnd <= note.step) {
      audible.push(note);
      continue;
    }
    audible.pop();
    if (previous.step < note.step) {
      audible.push({ ...previous, length: note.step - previous.step });
    }
    audible.push({ ...note, length: Math.max(previousEnd - note.step, note.length) });
  }
  return audible;
}

/** 同じ高さの次の音符か、曲の終わりまでに空いているマスの数。音符の上や曲の外なら 0 */
export function freeStepsAt(notes: readonly Note[], cell: Cell, end: number): number {
  if (notes.some((note) => covers(note, cell))) return 0;
  const nextSteps = notes
    .filter((note) => note.pitch === cell.pitch && note.step > cell.step)
    .map((note) => note.step);
  return Math.max(0, Math.min(end, ...nextSteps) - cell.step);
}

/** いちばん近くにある音符の音色。足した音だけ、周りと違う音になるのを防ぐ */
export function waveformNear(notes: readonly Note[], { pitch, step }: Cell): Waveform {
  let nearest = { distance: Infinity, waveform: DEFAULT_WAVEFORM };
  for (const note of notes) {
    const gap = Math.max(0, note.step - step, step - (note.step + note.length - 1));
    const distance = gap + Math.abs(note.pitch - pitch);
    if (distance < nearest.distance) {
      nearest = { distance, waveform: note.waveform ?? DEFAULT_WAVEFORM };
    }
  }
  return nearest.waveform;
}

const isNumberIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min && value <= max;
const isIntegerIn = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && isNumberIn(value, min, max);

function parseNote(value: unknown): Note {
  const note = (value ?? {}) as Partial<Record<keyof Note, unknown>>;
  if (
    typeof note.id !== 'string' ||
    !isIntegerIn(note.pitch, 0, 127) ||
    !isIntegerIn(note.step, 0, MAX_STEPS - 1) ||
    !isIntegerIn(note.length, 1, MAX_STEPS) ||
    !isNumberIn(note.velocity, 0, 1) ||
    !(note.waveform === undefined || WAVEFORMS.includes(note.waveform))
  ) {
    throw new Error('音符のデータが正しくありません');
  }
  return {
    id: note.id,
    pitch: note.pitch,
    step: note.step,
    length: note.length,
    velocity: note.velocity,
    ...(note.waveform === undefined ? {} : { waveform: note.waveform as Waveform }),
  };
}

/**
 * 外から来たデータ（ファイル、下書き、サンプル）を検証して Project にする。
 * このアプリで作れる曲は、必ずここを通ること。通らないと「保存したのに開けない」になる。
 */
export function parseProject(value: unknown): Project {
  const data = (value ?? {}) as Partial<Record<keyof Project, unknown>>;
  if (
    typeof data.name !== 'string' ||
    !isNumberIn(data.bpm, MIN_BPM, MAX_BPM) ||
    !isIntegerIn(data.bars, 1, MAX_BARS) ||
    !Array.isArray(data.notes)
  ) {
    throw new Error('プロジェクトのデータが正しくありません');
  }
  const seen = new Set<string>();
  const notes = data.notes.map((item) => {
    const note = parseNote(item);
    // 同じ id が2つあると、片方だけを選んだり消したりできない
    const unique = seen.has(note.id) ? { ...note, id: createNoteId() } : note;
    seen.add(unique.id);
    return unique;
  });
  return { name: data.name, bpm: data.bpm, bars: data.bars, notes };
}

export const serializeProject = (project: Project) => JSON.stringify(project, null, 2);
