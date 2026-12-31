import type { Note } from './types';

const beatDuration = (bpm: number) => 60 / bpm;
const frequency = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export async function playSequence(notes: Note[], bpm: number, bars: number) {
  const ctx = new AudioContext();
  const start = ctx.currentTime + 0.08;
  const beat = 60 / bpm;
  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.waveform ?? 'triangle';
    osc.frequency.value = frequency(note.pitch);
    const at = start + (note.step * beat) / 4;
    const duration = Math.max(0.06, (note.length * beat) / 4);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.16 * note.velocity, at + 0.012);
    gain.gain.setValueAtTime(0.12 * note.velocity, at + Math.max(0.02, duration - 0.025));
    gain.gain.linearRampToValueAtTime(0, at + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }
  const lastStep = notes.reduce((max, note) => Math.max(max, note.step + note.length), bars * 16);
  const totalMs = ((lastStep * beat) / 4) * 1000 + 250;
  window.setTimeout(() => void ctx.close(), totalMs);
}

export async function renderWav(notes: Note[], bpm: number, bars: number): Promise<Blob> {
  const sampleRate = 44100;
  const lastStep = notes.reduce((max, note) => Math.max(max, note.step + note.length), bars * 16);
  const duration = (lastStep * beatDuration(bpm)) / 4 + 0.5;
  const offline = new OfflineAudioContext(1, Math.ceil(sampleRate * duration), sampleRate);
  const beat = 60 / bpm;
  for (const note of notes) {
    const osc = offline.createOscillator();
    const gain = offline.createGain();
    osc.type = note.waveform ?? 'triangle';
    osc.frequency.value = frequency(note.pitch);
    const at = (note.step * beat) / 4;
    const length = (note.length * beat) / 4;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.16 * note.velocity, at + 0.012);
    gain.gain.setValueAtTime(0.12 * note.velocity, at + Math.max(0.02, length - 0.025));
    gain.gain.linearRampToValueAtTime(0, at + length);
    osc.connect(gain).connect(offline.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }
  const buffer = await offline.startRendering();
  const samples = buffer.getChannelData(0);
  const peak = samples.reduce((value, sample) => Math.max(value, Math.abs(sample)), 0);
  const normalization = peak > 0 ? Math.min(0.92 / peak, 1) : 1;
  const bytes = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(bytes);
  const write = (offset: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] * normalization));
    view.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true);
  }
  return new Blob([bytes], { type: 'audio/wav' });
}
