import { audibleNotes, MAX_BARS, MAX_BPM, MIN_BPM, STEPS_PER_BAR } from './project';
import type { Note, Project } from './types';

/** 4分音符1つ分の細かさ */
const TICKS_PER_QUARTER = 480;
const STEPS_PER_QUARTER = 4;
const TICKS_PER_STEP = TICKS_PER_QUARTER / STEPS_PER_QUARTER;
const DEFAULT_MICROSECONDS_PER_QUARTER = 500_000;

// ---- 書き出し ----

const asciiBytes = (text: string) => [...text].map((char) => char.charCodeAt(0));
const uint32 = (value: number) => [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff);
const uint16 = (value: number) => [(value >>> 8) & 0xff, value & 0xff];

/** MIDI の可変長整数。7ビットずつに分け、続きがあるバイトの最上位を立てる */
function variableLength(value: number): number[] {
  const bytes = [value & 0x7f];
  for (let rest = value >>> 7; rest > 0; rest >>>= 7) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
}

export function exportMidi(project: Project): Blob {
  const tempo = uint32(Math.round(60_000_000 / project.bpm)).slice(1);
  const events = audibleNotes(project).flatMap((note) => [
    {
      tick: note.step * TICKS_PER_STEP,
      order: 1,
      bytes: [0x90, note.pitch, Math.max(1, Math.round(note.velocity * 127))],
    },
    {
      tick: (note.step + note.length) * TICKS_PER_STEP,
      order: 0,
      bytes: [0x80, note.pitch, 0],
    },
  ]);
  // 同じ時刻では、前の音を止めてから次の音を鳴らす
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const track = [0, 0xff, 0x51, 3, ...tempo];
  let previousTick = 0;
  for (const event of events) {
    track.push(...variableLength(event.tick - previousTick), ...event.bytes);
    previousTick = event.tick;
  }
  track.push(0, 0xff, 0x2f, 0);

  const header = [
    ...asciiBytes('MThd'),
    ...uint32(6),
    ...uint16(0),
    ...uint16(1),
    ...uint16(TICKS_PER_QUARTER),
  ];
  const body = [...asciiBytes('MTrk'), ...uint32(track.length), ...track];
  return new Blob([new Uint8Array([...header, ...body])], { type: 'audio/midi' });
}

// ---- 読み込み ----

/** 10番目のチャンネルは打楽器専用で、音の高さが楽器の種類を表す。音階として鳴らすと曲が濁る */
const DRUM_CHANNEL = 9;

type RawNote = { channel: number; pitch: number; start: number; end: number; velocity: number };
type TempoEvent = { tick: number; microsecondsPerQuarter: number };

export type MidiImport = {
  project: Project;
  /** 扱える長さを超えたために読み込まなかった音符の数 */
  droppedNotes: number;
  /** 読み込まなかった打楽器の音の数 */
  drumNotes: number;
  /** 曲の途中のテンポ変更を無視したか */
  ignoredTempoChange: boolean;
  /** ファイルに書かれていたテンポ。扱える範囲の外なら project.bpm とは違う */
  writtenBpm: number;
};

/** 読んだ分だけ位置が進む。ファイルの終わりを越えて読むと例外になる */
class ByteReader {
  position = 0;
  constructor(private readonly view: DataView) {}

  get atEnd(): boolean {
    return this.position >= this.view.byteLength;
  }
  peek(): number {
    return this.view.getUint8(this.position);
  }
  uint8(): number {
    const value = this.peek();
    this.position += 1;
    return value;
  }
  uint16(): number {
    return this.uint8() * 0x100 + this.uint8();
  }
  uint24(): number {
    return this.uint8() * 0x10000 + this.uint16();
  }
  uint32(): number {
    return this.uint16() * 0x10000 + this.uint16();
  }
  variableLength(): number {
    let value = 0;
    for (;;) {
      const byte = this.uint8();
      value = value * 0x80 + (byte & 0x7f);
      if (byte < 0x80) return value;
    }
  }
  chunkName(): string {
    return String.fromCharCode(this.uint8(), this.uint8(), this.uint8(), this.uint8());
  }
  skip(bytes: number): void {
    this.position += bytes;
  }
}

function readTrack(
  reader: ByteReader,
  trackEnd: number,
  notes: RawNote[],
  tempos: TempoEvent[],
  hangingNoteTicks: number,
): void {
  const sounding = new Map<
    number,
    { start: number; velocity: number; waiting: number; stopped: number | null }
  >();
  let tick = 0;
  let runningStatus = 0;

  const finish = (key: number, end: number) => {
    const note = sounding.get(key);
    if (!note) return;
    sounding.delete(key);
    const { start, velocity } = note;
    notes.push({
      channel: key >> 7,
      pitch: key & 0x7f,
      start,
      end: Math.max(end, start + 1),
      velocity,
    });
  };

  while (reader.position < trackEnd) {
    tick += reader.variableLength();
    // 状態バイトは、直前と同じなら省略される
    const status = reader.peek() >= 0x80 ? reader.uint8() : runningStatus;

    if (status === 0xff) {
      const type = reader.uint8();
      const length = reader.variableLength();
      if (type === 0x2f) break;
      if (type === 0x51 && length === 3) {
        tempos.push({ tick, microsecondsPerQuarter: reader.uint24() });
      } else {
        reader.skip(length);
      }
      continue;
    }
    if (status === 0xf0 || status === 0xf7) {
      // 機種ごとの設定。長さを読み終えた位置から数えて読み飛ばす
      const length = reader.variableLength();
      reader.skip(length);
      continue;
    }
    if (status < 0x80 || status > 0xef) throw new Error('MIDI の命令を読み取れません');

    runningStatus = status;
    const command = status & 0xf0;
    const first = reader.uint8();
    const second = command === 0xc0 || command === 0xd0 ? 0 : reader.uint8();
    const key = ((status & 0x0f) << 7) | first;
    if (command === 0x90 && second > 0) {
      // 前の音がまだ鳴っていたら、ここで引き継ぐ。前の音のための「止める」は、後から届くことがある
      const previous = sounding.get(key);
      finish(key, previous?.stopped ?? tick);
      sounding.set(key, {
        start: tick,
        velocity: Math.min(1, second / 127),
        waiting: (previous?.waiting ?? 0) + 1,
        stopped: null,
      });
    } else if (command === 0x80 || command === 0x90) {
      const note = sounding.get(key);
      if (!note) continue;
      note.waiting -= 1;
      if (tick > note.start) note.stopped = tick;
      if (note.waiting === 0) finish(key, tick);
    }
  }
  // 止める命令が無い音は、鳴りっぱなしにせず短く切る
  for (const [key, note] of [...sounding]) {
    finish(key, note.stopped ?? note.start + hangingNoteTicks);
  }
}

/**
 * 高さと始まりが同じ音は、いちばん長いものだけを残す。
 * 複数のトラックが同じ旋律を重ねた曲で、下に隠れて見えない音符ができるのを防ぐ。
 */
function withoutDoubles(notes: readonly Note[]): Note[] {
  const longest = new Map<string, Note>();
  for (const note of notes) {
    const key = `${note.pitch}/${note.step}`;
    if (note.length > (longest.get(key)?.length ?? 0)) longest.set(key, note);
  }
  return [...longest.values()];
}

export function importMidi(buffer: ArrayBuffer, name: string): MidiImport {
  const reader = new ByteReader(new DataView(buffer));
  if (reader.chunkName() !== 'MThd') throw new Error('MIDI ファイルではありません');
  const headerLength = reader.uint32();
  const headerEnd = reader.position + headerLength;
  const format = reader.uint16();
  const trackCount = reader.uint16();
  const ticksPerQuarter = reader.uint16();
  if (format > 1 || trackCount === 0 || ticksPerQuarter === 0 || ticksPerQuarter >= 0x8000) {
    throw new Error('対応していない MIDI の形式です');
  }
  reader.position = headerEnd;

  const ticksPerStep = ticksPerQuarter / STEPS_PER_QUARTER;
  const everyNote: RawNote[] = [];
  const tempos: TempoEvent[] = [];
  for (let tracks = 0; tracks < trackCount && !reader.atEnd;) {
    const chunkName = reader.chunkName();
    const chunkLength = reader.uint32();
    const chunkEnd = reader.position + chunkLength;
    if (chunkName === 'MTrk') {
      readTrack(reader, chunkEnd, everyNote, tempos, ticksPerStep);
      tracks += 1;
    }
    // 知らない種類のかたまりは読み飛ばす決まり
    reader.position = chunkEnd;
  }

  const rawNotes = everyNote.filter((raw) => raw.channel !== DRUM_CHANNEL);
  const maxSteps = MAX_BARS * STEPS_PER_BAR;
  const allNotes = rawNotes.map((raw, index): Note => {
    const step = Math.round(raw.start / ticksPerStep);
    const end = Math.round(raw.end / ticksPerStep);
    return {
      id: `midi-${index}`,
      pitch: raw.pitch,
      step,
      length: Math.max(1, end - step),
      velocity: raw.velocity,
    };
  });
  const fitting = allNotes
    .filter((note) => note.step < maxSteps)
    .map((note) => ({ ...note, length: Math.min(note.length, maxSteps - note.step) }));
  const notes = withoutDoubles(fitting);
  const lastStep = notes.reduce((last, note) => Math.max(last, note.step + note.length), 0);

  // 音が鳴り始める時点で効いているテンポを、曲全体のテンポとする
  const firstTick = rawNotes.reduce((earliest, raw) => Math.min(earliest, raw.start), Infinity);
  const sortedTempos = [...tempos].sort((a, b) => a.tick - b.tick);
  const mainTempo =
    sortedTempos.filter((tempo) => tempo.tick <= firstTick).at(-1)?.microsecondsPerQuarter ??
    DEFAULT_MICROSECONDS_PER_QUARTER;
  const bpm = Math.round(60_000_000 / mainTempo);

  return {
    project: {
      name,
      bpm: Math.max(MIN_BPM, Math.min(MAX_BPM, bpm)),
      bars: Math.max(1, Math.ceil(lastStep / STEPS_PER_BAR)),
      notes,
    },
    droppedNotes: allNotes.length - fitting.length,
    drumNotes: everyNote.length - rawNotes.length,
    writtenBpm: bpm,
    ignoredTempoChange: sortedTempos.some(
      (tempo) => tempo.tick > firstTick && tempo.microsecondsPerQuarter !== mainTempo,
    ),
  };
}
