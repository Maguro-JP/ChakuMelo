export type Waveform = 'sine' | 'triangle' | 'square' | 'sawtooth';
export type Note = {
  id: string;
  pitch: number;
  step: number;
  length: number;
  velocity: number;
  waveform?: Waveform;
};
export type Project = { name: string; bpm: number; bars: number; notes: Note[] };
