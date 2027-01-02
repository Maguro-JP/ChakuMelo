import { audibleNotes, DEFAULT_WAVEFORM, projectSeconds, secondsPerStep } from './project';
import type { Note, Project, Samples } from './types';

const SAMPLE_RATE = 44_100;
const ATTACK_SECONDS = 0.012;
const RELEASE_SECONDS = 0.025;
const NOTE_LEVEL = 0.16;
/**
 * 波形はこの長さごとに区切って作る。一度に作ると、鳴っていない音の分まで計算が延び、
 * 音の多い MIDI では試聴を押してから鳴るまで何秒も待つことになる。
 */
const SECTION_FRAMES = SAMPLE_RATE * 4;
/** 同時に作る区切りの数。増やすほど速いが、長い音の多い曲ではその分だけメモリーを使う */
const PARALLEL_SECTIONS = 4;
/** 曲の後ろに付ける無音。最後の音が端末側で切れるのを防ぐ */
const TAIL_SECONDS = 0.5;
/** 鳴っている部分の実効値。一般的な音楽と同じくらいの大きさで、着信に気付ける音量にする */
const TARGET_LEVEL = 0.2;
const MAX_PEAK = 0.92;
const SILENCE = 1e-4;

const frequencyOf = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

function scheduleNote(
  context: BaseAudioContext,
  note: Note,
  stepSeconds: number,
  sectionStart: number,
): void {
  const start = note.step * stepSeconds - sectionStart;
  const end = start + note.length * stepSeconds;
  const level = NOTE_LEVEL * note.velocity;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = note.waveform ?? DEFAULT_WAVEFORM;
  oscillator.frequency.value = frequencyOf(note.pitch);
  // 音量は必ず連続して変える。急に変えると「プツッ」という雑音になる
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + ATTACK_SECONDS);
  gain.gain.setValueAtTime(level, Math.max(start + ATTACK_SECONDS, end - RELEASE_SECONDS));
  gain.gain.linearRampToValueAtTime(0, end);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(end);
}

/** 同じ区切りで鳴り始める音符を、最後の音が鳴り終わるところまで波形にして data に足す */
async function mixSection(
  data: Float32Array,
  firstFrame: number,
  notes: readonly Note[],
  stepSeconds: number,
): Promise<void> {
  const end = Math.max(...notes.map((note) => note.step + note.length)) * stepSeconds;
  const lastFrame = Math.min(data.length, Math.ceil(end * SAMPLE_RATE));
  const context = new OfflineAudioContext(1, lastFrame - firstFrame, SAMPLE_RATE);
  for (const note of notes) scheduleNote(context, note, stepSeconds, firstFrame / SAMPLE_RATE);
  const section = (await context.startRendering()).getChannelData(0);
  for (let index = 0; index < section.length; index += 1) {
    data[firstFrame + index] += section[index];
  }
}

/**
 * 音の種類や重なり方が違っても、同じくらいの大きさに聞こえるようにそろえる。
 * 休符を含めて平均すると、間の多い曲ほど大きくなりすぎるため、鳴っている部分だけを測る。
 */
export function evenOutLevel(data: Float32Array): void {
  let peak = 0;
  let energy = 0;
  let sounding = 0;
  for (let index = 0; index < data.length; index += 1) {
    const size = Math.abs(data[index]);
    if (size < SILENCE) continue;
    if (size > peak) peak = size;
    energy += size * size;
    sounding += 1;
  }
  if (sounding === 0) return;
  const gain = Math.min(TARGET_LEVEL / Math.sqrt(energy / sounding), MAX_PEAK / peak);
  for (let index = 0; index < data.length; index += 1) data[index] *= gain;
}

async function mixProject(project: Project): Promise<Samples> {
  const seconds = projectSeconds(project) + TAIL_SECONDS;
  const data = new Float32Array(Math.floor(SAMPLE_RATE * seconds));
  const stepSeconds = secondsPerStep(project.bpm);
  const sections = new Map<number, Note[]>();
  for (const note of audibleNotes(project)) {
    const section = Math.floor((note.step * stepSeconds * SAMPLE_RATE) / SECTION_FRAMES);
    const notes = sections.get(section);
    if (notes) notes.push(note);
    else sections.set(section, [note]);
  }
  const waiting = [...sections];
  const mixWaiting = async () => {
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const [section, notes] = next;
      await mixSection(data, section * SECTION_FRAMES, notes, stepSeconds);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_SECTIONS }, mixWaiting));
  evenOutLevel(data);
  return { channels: [data], sampleRate: SAMPLE_RATE };
}

/** 直前に作った波形。編集するたびに project は別のものになるので、古い音が残ることはない */
let latest: { project: Project; samples: Promise<Samples> } | null = null;

/**
 * 曲を波形にする。試聴も書き出しもこの結果を使うので、聞こえた音がそのまま保存される。
 * maxSeconds は、後ろの無音を削ってでも守る上限。
 */
export async function renderProject(project: Project, maxSeconds = Infinity): Promise<Samples> {
  if (latest?.project !== project) {
    const samples = mixProject(project);
    latest = { project, samples };
    samples.catch(() => {
      if (latest?.samples === samples) latest = null;
    });
  }
  const { channels, sampleRate } = await latest.samples;
  const maxFrames = Math.floor(sampleRate * maxSeconds);
  return { channels: channels.map((channel) => channel.subarray(0, maxFrames)), sampleRate };
}
