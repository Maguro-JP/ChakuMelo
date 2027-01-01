import { useRef, useState } from 'react';
import {
  createClipSettings,
  decodeAudioFile,
  USUAL_CLIP_SECONDS,
  type ClipSettings,
} from '../clip';
import { recallClip, rememberClip, type ClipFile } from '../clipMemory';
import { withoutExtension } from '../download';
import { createHistory } from '../history';
import { quoted } from '../quoted';
import { isSongName } from '../songFile';
import { useAutoSave } from './useAutoSave';
import { useHistory } from './useHistory';

export type Clip = { file: ClipFile; buffer: AudioBuffer; settings: ClipSettings };

/** 音声の切り出しの状態。音声を読み込むまで、clip は null */
export function useClip(callbacks: {
  /** replaced は、前の音声があって「元に戻す」で戻れるか */
  onLoad: (message: string, replaced: boolean) => void;
  onError: (message: string, error: unknown) => void;
}) {
  const { history, setHistory, edit, ...rest } = useHistory(() => createHistory<Clip | null>(null));
  const clip = history.present;
  const [loading, setLoading] = useState(false);
  const [remembered, setRemembered] = useState(true);
  const latestLoad = useRef(0);

  useAutoSave(clip, () => {
    if (clip) setRemembered(rememberClip(clip.file, clip.settings));
  });

  const load = async (file: File) => {
    latestLoad.current += 1;
    const id = latestLoad.current;
    // 読み込んでいる間に別のファイルを選んだら、後から選んだほうだけを使う
    const outdated = () => id !== latestLoad.current;
    setLoading(true);
    try {
      const buffer = await decodeAudioFile(file);
      if (outdated()) return;
      const { duration } = buffer;
      const settings = recallClip(file, duration) ?? createClipSettings(duration);
      // 音声は1曲で100MBを超えることもある。抱え込まないように、戻れるのは直前の1つまでにする
      setHistory(({ present }) =>
        createHistory<Clip | null>({ file, buffer, settings }, present ? [present] : []),
      );
      const messages = [`${quoted(withoutExtension(file.name))}を読み込みました。`];
      if (settings.start > 0 || settings.endChosen) {
        messages.push('前に選んだ範囲から続けられます。');
      } else if (duration > USUAL_CLIP_SECONDS) {
        messages.push(`はじめの ${USUAL_CLIP_SECONDS} 秒を選んであります。`);
      }
      callbacks.onLoad(messages.join(''), clip !== null);
    } catch (error) {
      if (outdated()) return;
      const reason = isSongName(file.name)
        ? 'MIDI や保存した曲は、画面の上の「開く」で選んでください。'
        : 'MP3・WAV・M4A などの、著作権保護の付いていないファイルを選んでください。';
      callbacks.onError(`この音声ファイルは読み込めませんでした。${reason}`, error);
    } finally {
      if (!outdated()) setLoading(false);
    }
  };

  return {
    ...rest,
    clip,
    loading,
    /** 選んだ範囲を、このブラウザに残せているか */
    remembered,
    load,
    edit: (change: (settings: ClipSettings) => ClipSettings, mergeKey?: string) =>
      edit((current) => current && { ...current, settings: change(current.settings) }, mergeKey),
  };
}
