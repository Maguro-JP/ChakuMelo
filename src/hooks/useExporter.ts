import { useState } from 'react';
import { encodeAudio, type EncodedFormat } from '../encode';
import { nextPaint } from '../nextPaint';
import type { Samples } from '../types';
import { encodeWav } from '../wav';
import type { PlayerSource } from './usePlayer';

export type AudioFormat = 'wav' | EncodedFormat;

export type ExportJob = {
  source: PlayerSource;
  format: AudioFormat;
  /** 拡張子を除いたファイル名 */
  name: string;
  render: () => Samples | Promise<Samples>;
};

export type ExportProgress = Pick<ExportJob, 'source' | 'format'> & {
  message: string;
  /** 変換エンジンを読み込んでいる間だけ、0〜1 で入る */
  loaded?: number;
};

/** 書き出しは同時に1つだけ。変換エンジンが1つしか無いため */
export function useExporter(callbacks: {
  onReady: (file: Blob, filename: string, format: AudioFormat) => void;
  onError: (error: unknown, format: AudioFormat) => void;
}) {
  const [progress, setProgress] = useState<ExportProgress | null>(null);

  const run = async ({ source, format, name, render }: ExportJob) => {
    if (progress) return;
    const report = (message: string, loaded?: number) =>
      setProgress({ source, format, message, loaded });
    report('音を作っています');
    try {
      await nextPaint();
      const wav = encodeWav(await render());
      const file =
        format === 'wav'
          ? wav
          : await encodeAudio(wav, format, {
              onLoading: (loaded) =>
                report('変換エンジンを準備しています（初回だけ約10MBを読み込みます）', loaded),
              onEncoding: () => report('変換しています'),
            });
      callbacks.onReady(file, `${name}.${format}`, format);
    } catch (error) {
      callbacks.onError(error, format);
    } finally {
      setProgress(null);
    }
  };

  return { progress, run };
}
