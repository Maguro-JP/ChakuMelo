export type Note = { id: string; pitch: number; step: number; length: number; velocity: number };
export type Project = { name: string; bpm: number; bars: number; notes: Note[] };