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
    })().catch((error) => { loading = null; throw error; });
  }
  return loading;
}

export async function encodeM4R(wav: Blob, onLog?: (message: string) => void): Promise<Blob> {
  const ffmpeg = await getEncoder(onLog);
  const input = 'chakumelo-input.wav';
  const output = 'chakumelo-ringtone.m4r';
  await ffmpeg.writeFile(input, await fetchFile(wav));
  const exitCode = await ffmpeg.exec(['-y', '-i', input, '-vn', '-c:a', 'aac', '-b:a', '128k', '-f', 'ipod', output]);
  if (exitCode !== 0) throw new Error(`AAC encoding failed: ${exitCode}`);
  const data = await ffmpeg.readFile(output);
  await ffmpeg.deleteFile(input);
  await ffmpeg.deleteFile(output);
  if (typeof data === 'string') throw new Error('Unexpected text output from AAC encoder');
  return new Blob([data], { type: 'audio/mp4' });
}
