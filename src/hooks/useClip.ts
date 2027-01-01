import { useRef, useState } from 'react';
import {
  createClipSettings,
  decodeAudioFile,
  USUAL_CLIP_SECONDS,
  type ClipSettings,
} from '../clip';
import { recallClip, rememberClip } from '../clipMemory';
import { withoutExtension } from '../download';
import { createHistory, type History } from '../history';
import { quoted } from '../quoted';
import { isSongName } from '../songFile';
import { useAutoSave } from './useAutoSave';
import { useHistory } from './useHistory';

export type Clip = {
  file: File;
  buffer: AudioBuffer;
  settings: ClipSettings;
  /** この画面で録音したもの。ファイルと違い、選び直すことができない */
  recorded: boolean;
};

/** 残しておく録音の数。長い録音が続いても、メモリを使い切らないようにする */
const MAX_RECORDINGS = 5;

/**
 * 別の音声に替えるときに、「元に戻す」で戻れるように残すもの。
 * 音声は1曲で100MBを超えることもあるので、ファイルは直前の1つだけにする。
 * 録音は選び直せないため、取り直しを続けても前のものを残す。
 */
function keepForUndo({ past, present, future }: History<Clip | null>): Clip[] {
  const latest = new Map<AudioBuffer, Clip>();
  for (const clip of [...past, ...future, present]) {
    if (!clip) continue;
    // 同じ音声は、最後の状態だけを、最後の順番で残す
    latest.delete(clip.buffer);
    latest.set(clip.buffer, clip);
  }
  const recordings = [...latest.values()].filter((clip) => clip.recorded).slice(-MAX_RECORDINGS);
  return [...latest.values()].filter((clip) => clip === present || recordings.includes(clip));
}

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
  /** 読み込んでいる途中の録音と、音として読めなかった録音。どちらも、まだほかのどこにも無い */
  const [pending, setPending] = useState<readonly File[]>([]);
  const [unreadable, setUnreadable] = useState<File | null>(null);
  const [saved, setSaved] = useState<readonly File[]>([]);
  const recordings = [...history.past, clip, ...history.future].flatMap((item) =>
    item?.recorded ? [item.file] : [],
  );

  useAutoSave(clip, () => {
    if (clip) setRemembered(rememberClip(clip.file, clip.settings));
  });

  const load = async (file: File, recorded = false) => {
    latestLoad.current += 1;
    const id = latestLoad.current;
    // 読み込んでいる間に別のファイルを選んだら、後から選んだほうだけを使う
    const outdated = () => id !== latestLoad.current;
    setLoading(true);
    if (recorded) setPending((files) => [...files, file]);
    try {
      const buffer = await decodeAudioFile(file);
      if (outdated() && !recorded) return;
      const { duration } = buffer;
      const settings = recallClip(file, duration) ?? createClipSettings(duration);
      if (outdated()) {
        // 録音は選び直せない。後から選んだファイルの手前に入れて、「元に戻す」で戻れるようにする
        const late = { file, buffer, settings, recorded };
        setHistory((current) =>
          current.present === null
            ? createHistory<Clip | null>(late)
            : { ...current, past: [...current.past, late], lastMerge: null },
        );
        return;
      }
      setHistory((current) =>
        createHistory<Clip | null>({ file, buffer, settings, recorded }, keepForUndo(current)),
      );
      const messages = [
        recorded
          ? `${duration.toFixed(1)} 秒を録音しました。`
          : `${quoted(withoutExtension(file.name))}を読み込みました。`,
      ];
      if (settings.start > 0 || settings.endChosen) {
        messages.push('前に選んだ範囲から続けられます。');
      } else if (duration > USUAL_CLIP_SECONDS) {
        messages.push(`はじめの ${USUAL_CLIP_SECONDS} 秒を選んであります。`);
      }
      callbacks.onLoad(messages.join(''), clip !== null);
    } catch (error) {
      if (recorded) {
        if (file.size > 0) setUnreadable(file);
        callbacks.onError(
          file.size > 0
            ? '録音した音を読み込めませんでした。録音は「録音を保存」でファイルに残せます。'
            : '録音できませんでした。もう一度お試しください。',
          error,
        );
        return;
      }
      if (outdated()) return;
      const reason = isSongName(file.name)
        ? 'MIDI や保存した曲は、画面の上の「開く」で選んでください。'
        : 'MP3・WAV・M4A などの、著作権保護の付いていないファイルを選んでください。';
      callbacks.onError(`この音声ファイルは読み込めませんでした。${reason}`, error);
    } finally {
      if (!outdated()) setLoading(false);
      if (recorded) setPending((files) => files.filter((item) => item !== file));
    }
  };

  return {
    ...rest,
    clip,
    loading,
    /** 選んだ範囲を、このブラウザに残せているか */
    remembered,
    /** 音として読めなかった録音。ファイルに残すことはできる */
    unreadable,
    /** ファイルに残していない録音があるか。「元に戻す」で戻れるものも含む */
    hasUnsaved:
      pending.length > 0 || unreadable !== null || recordings.some((file) => !saved.includes(file)),
    isSaved: (file: File) => saved.includes(file),
    markSaved: (file: File) => {
      setSaved((files) => [...files, file]);
      setUnreadable((current) => (current === file ? null : current));
    },
    load,
    edit: (change: (settings: ClipSettings) => ClipSettings, mergeKey?: string) =>
      edit((current) => current && { ...current, settings: change(current.settings) }, mergeKey),
  };
}
