import type { Note, Project } from './types';

const PPQ = 480;
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
function vlq(value: number): number[] {
  let buffer = value & 0x7f;
  const out: number[] = [];
  while ((value >>= 7)) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    out.push(buffer & 255);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return out;
}
export function exportMidi(project: Project): Blob {
  const events: { tick: number; bytes: number[]; order: number }[] = [];
  const micros = Math.round(60_000_000 / project.bpm);
  events.push({
    tick: 0,
    bytes: [0xff, 0x51, 3, (micros >>> 16) & 255, (micros >>> 8) & 255, micros & 255],
    order: 0,
  });
  for (const note of project.notes) {
    const start = Math.max(0, Math.round((note.step * PPQ) / 4));
    const end = start + Math.max(1, Math.round((note.length * PPQ) / 4));
    events.push({
      tick: start,
      bytes: [0x90, note.pitch, Math.max(1, Math.min(127, Math.round(note.velocity * 127)))],
      order: 1,
    });
    events.push({ tick: end, bytes: [0x80, note.pitch, 0], order: 0 });
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const track: number[] = [];
  let previous = 0;
  for (const event of events) {
    track.push(...vlq(event.tick - previous), ...event.bytes);
    previous = event.tick;
  }
  track.push(0, 0xff, 0x2f, 0);
  const header = [...text('MThd'), ...u32(6), ...u16(0), ...u16(1), ...u16(PPQ)];
  const body = [...text('MTrk'), ...u32(track.length), ...track];
  return new Blob([new Uint8Array([...header, ...body])], { type: 'audio/midi' });
}
export function importMidi(buffer: ArrayBuffer, name = 'インポートしたMIDI'): Project {
  const d = new DataView(buffer);
  let p = 0;
  const read32 = () => {
    const n = d.getUint32(p);
    p += 4;
    return n;
  };
  const read16 = () => {
    const n = d.getUint16(p);
    p += 2;
    return n;
  };
  const readVLQ = () => {
    let n = 0,
      b = 0;
    do {
      if (p >= d.byteLength) throw Error('MIDI data truncated');
      b = d.getUint8(p++);
      n = (n << 7) | (b & 127);
    } while (b & 128);
    return n;
  };
  const tag = (s: string) => {
    for (const c of s) {
      if (p >= d.byteLength || d.getUint8(p++) !== c.charCodeAt(0))
        throw Error('Invalid MIDI header');
    }
  };
  tag('MThd');
  const headerLength = read32();
  if (headerLength < 6) throw Error('Invalid MIDI header');
  const format = read16(),
    tracks = read16(),
    division = read16();
  p = 8 + headerLength;
  if (format > 1 || !tracks || !division || division & 0x8000)
    throw Error('Unsupported MIDI format');
  const active = new Map<string, { tick: number; velocity: number }>(),
    raw: { pitch: number; start: number; end: number; velocity: number }[] = [];
  let tempo = 500000,
    maxTick = 0;
  for (let t = 0; t < tracks; t++) {
    tag('MTrk');
    const length = read32(),
      end = p + length;
    let tick = 0,
      running = 0;
    while (p < end) {
      tick += readVLQ();
      maxTick = Math.max(maxTick, tick);
      let status = d.getUint8(p);
      if (status & 0x80) {
        p++;
        running = status;
      } else {
        if (!running) throw Error('Invalid running status');
        status = running;
      }
      if (status === 0xff) {
        const type = d.getUint8(p++),
          size = readVLQ();
        if (type === 0x51 && size === 3)
          tempo = (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2);
        p += size;
        if (type === 0x2f) break;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        p += readVLQ();
        continue;
      }
      const command = status & 0xf0;
      const channel = status & 0x0f;
      const a = d.getUint8(p++);
      const b = command === 0xc0 || command === 0xd0 ? 0 : d.getUint8(p++);
      const key = channel + ':' + a;
      if (command === 0x90 && b > 0) active.set(key, { tick, velocity: b / 127 });
      else if (command === 0x80 || (command === 0x90 && b === 0)) {
        const start = active.get(key);
        if (start) {
          raw.push({
            pitch: a,
            start: start.tick,
            end: Math.max(tick, start.tick + 1),
            velocity: start.velocity,
          });
          active.delete(key);
        }
      }
    }
    p = end;
  }
  for (const [key, start] of active) {
    const pitch = Number(key.split(':')[1]);
    raw.push({
      pitch,
      start: start.tick,
      end: start.tick + division / 4,
      velocity: start.velocity,
    });
  }
  const notes: Note[] = raw.map((n, i) => ({
    id: `midi-${i}-${n.pitch}-${n.start}`,
    pitch: n.pitch,
    step: Math.max(0, Math.round((n.start / division) * 4)),
    length: Math.max(1, Math.round(((n.end - n.start) / division) * 4)),
    velocity: n.velocity,
  }));
  const beatSeconds = tempo / 1_000_000,
    bpm = Math.max(40, Math.min(240, Math.round(60 / beatSeconds)));
  const lastStep = notes.reduce((m, n) => Math.max(m, n.step + n.length), 16);
  const bars = Math.max(1, Math.min(32, Math.ceil(lastStep / 16)));
  return { name, bpm, bars, notes };
}
