export type Waveform = 'sine' | 'triangle' | 'square' | 'sawtooth';

/** 1ステップは16分音符。waveform が無い音符は triangle で鳴らす */
export type Note = {
  id: string;
  pitch: number;
  step: number;
  length: number;
  velocity: number;
  waveform?: Waveform;
};

export type Project = { name: string; bpm: number; bars: number; notes: Note[] };

/** チャンネルごとの波形。試聴と書き出しは必ず同じ Samples を受け取る */
export type Samples = { channels: Float32Array[]; sampleRate: number };
