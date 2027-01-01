import { withoutExtension } from './download';
import { importMidi } from './midi';
import { MAX_BARS, MAX_BPM, MIN_BPM, parseProject } from './project';
import { quoted } from './quoted';
import type { Project } from './types';

/** message は、利用者にそのまま見せる文にする */
export class SongFileError extends Error {}

export type OpenedSong = { project: Project; message: string };

const isMidi = (data: ArrayBuffer) => new TextDecoder().decode(data.slice(0, 4)) === 'MThd';
const isAudioName = (filename: string) => /\.(mp3|m4a|m4r|aac|wav|ogg|flac|aiff?)$/i.test(filename);
/** 「開く」で読むファイルの名前か。音声の欄で選ばれたときの案内に使う */
export const isSongName = (filename: string) => /\.(midi?|json)$/i.test(filename);

function readMidi(data: ArrayBuffer, filename: string): OpenedSong {
  const imported = importMidi(data, withoutExtension(filename));
  const { droppedNotes, drumNotes, ignoredTempoChange, writtenBpm } = imported;
  // 保存した曲と同じ検査を通す。通らない曲を開くと、保存しても二度と開けなくなる
  const project = parseProject(imported.project);
  if (project.notes.length === 0) {
    if (droppedNotes > 0) {
      throw new SongFileError(
        `${MAX_BARS}小節より後ろから始まる MIDI です。前の空白を縮めてから選んでください。`,
      );
    }
    throw new SongFileError(
      drumNotes > 0
        ? '打楽器だけの MIDI です。メロディの入ったものを選んでください。'
        : '音符が入っていない MIDI です。',
    );
  }
  const messages = [`${quoted(project.name)}を読み込みました。`];
  if (drumNotes > 0) messages.push(`打楽器の ${drumNotes} 音は入っていません。`);
  if (droppedNotes > 0) {
    messages.push(`${MAX_BARS}小節より後ろの ${droppedNotes} 音は入っていません。`);
  }
  if (writtenBpm !== project.bpm) {
    messages.push(
      `テンポ ${writtenBpm} は、扱える範囲（${MIN_BPM}〜${MAX_BPM}）の ${project.bpm} にしました。`,
    );
  }
  if (ignoredTempoChange) {
    messages.push('途中のテンポ変更は使わず、始まりのテンポにそろえました。');
  }
  return { project, message: messages.join('') };
}

function readSaved(data: ArrayBuffer, filename: string): OpenedSong {
  const project = parseProject(JSON.parse(new TextDecoder().decode(data)));
  return { project, message: `${quoted(project.name || filename)}を開きました。` };
}

/** 保存した曲（JSON）か MIDI を読む。拡張子は書き換わっていることがあるので、中身で見分ける */
export function readSong(data: ArrayBuffer, filename: string): OpenedSong {
  const midi = isMidi(data);
  if (!midi && isAudioName(filename)) {
    throw new SongFileError('音声ファイルは、下の「録音や音声ファイルから作る」で選んでください。');
  }
  try {
    return midi ? readMidi(data, filename) : readSaved(data, filename);
  } catch (error) {
    if (error instanceof SongFileError) throw error;
    throw new SongFileError(
      midi
        ? 'MIDI の内容を読み取れません。ファイルが壊れているか、対応していない形式です。'
        : 'ChakuMelo で保存したファイル（.json）か、MIDI（.mid）を選んでください。',
      { cause: error },
    );
  }
}
