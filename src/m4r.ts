import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let instance: FFmpeg | null = null;
let loading: Promise<FFmpeg> | null = null;

async function getEncoder(onLog?: (message: string) => void): Promise<FFmpeg> {
  if (instance?.loaded) return instance;
  if (!loading) {
    loading = (async () => {
      const ffmpeg = new FFmpeg();
      ffmpeg.on('log', ({ message }) => onLog?.(message));
      const base = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd';
      await ffmpeg.load({
        coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
      });
      instance = ffmpeg;
      return ffmpeg;
    })().catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

export async function encodeM4R(wav: Blob, onLog?: (message: string) => void): Promise<Blob> {
  const ffmpeg = await getEncoder(onLog);
  const input = 'chakumelo-input.wav';
  const output = 'chakumelo-ringtone.m4r';
  await ffmpeg.writeFile(input, await fetchFile(wav));
  const exitCode = await ffmpeg.exec([
    '-y',
    '-i',
    input,
    '-vn',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-f',
    'ipod',
    output,
  ]);
  if (exitCode !== 0) throw new Error(`AAC encoding failed: ${exitCode}`);
  const data = await ffmpeg.readFile(output);
  await ffmpeg.deleteFile(input);
  await ffmpeg.deleteFile(output);
  if (typeof data === 'string') throw new Error('Unexpected text output from AAC encoder');
  return new Blob([data], { type: 'audio/mp4' });
}

export async function encodeMp3(wav: Blob, bitrate = 192): Promise<Blob> {
  const ffmpeg = await getEncoder();
  const input = 'chakumelo-mp3-input.wav';
  const output = 'chakumelo-ringtone.mp3';
  await ffmpeg.writeFile(input, await fetchFile(wav));
  const selectedBitrate = String(Math.max(96, Math.min(320, bitrate))) + 'k';
  const exitCode = await ffmpeg.exec([
    '-y',
    '-i',
    input,
    '-vn',
    '-c:a',
    'libmp3lame',
    '-b:a',
    selectedBitrate,
    '-ar',
    '44100',
    '-ac',
    '2',
    output,
  ]);
  if (exitCode !== 0) throw new Error('MP3 encoding failed: ' + exitCode);
  const data = await ffmpeg.readFile(output);
  await ffmpeg.deleteFile(input);
  await ffmpeg.deleteFile(output);
  if (typeof data === 'string') throw new Error('Unexpected text output from MP3 encoder');
  return new Blob([data], { type: 'audio/mpeg' });
}
