import { createClipSettings, type ClipSettings } from './clip';

const MEMORY_KEY = 'chakumelo.clips';
/** 覚えておくファイルの数。超えたら古いものから忘れる */
const MAX_FILES = 20;

/** 同じファイルかどうかは、名前と大きさで見分ける */
export type ClipFile = Pick<File, 'name' | 'size'>;
type Memory = { file: string; settings: ClipSettings };
type MemoryStorage = () => Pick<Storage, 'getItem' | 'setItem'>;

const browserStorage: MemoryStorage = () => localStorage;
const keyOf = ({ name, size }: ClipFile) => `${size}:${name}`;

function readAll(storage: MemoryStorage): Partial<Memory>[] {
  try {
    const data: unknown = JSON.parse(storage().getItem(MEMORY_KEY) ?? '[]');
    return Array.isArray(data) ? data.filter((item) => item !== null) : [];
  } catch {
    return [];
  }
}

/**
 * 前に同じファイルで選んだ範囲や音量。無ければ null。
 * 音声そのものは大きくてブラウザに残せない。選び直したときに、続きから始められるようにする。
 */
export function recallClip(
  file: ClipFile,
  duration: number,
  storage = browserStorage,
): ClipSettings | null {
  const found = readAll(storage).find((memory) => memory.file === keyOf(file))?.settings;
  if (!found) return null;
  const settings = { ...createClipSettings(duration), ...found };
  const { start, end, fadeIn, fadeOut, volume } = settings;
  const usable =
    [start, end, fadeIn, fadeOut, volume].every((value) => Number.isFinite(value) && value >= 0) &&
    start < end &&
    end <= duration;
  return usable ? settings : null;
}

/** 残せたかを返す */
export function rememberClip(
  file: ClipFile,
  settings: ClipSettings,
  storage = browserStorage,
): boolean {
  const others = readAll(storage).filter((memory) => memory.file !== keyOf(file));
  const memories = [...others, { file: keyOf(file), settings }].slice(-MAX_FILES);
  try {
    storage().setItem(MEMORY_KEY, JSON.stringify(memories));
    return true;
  } catch {
    return false;
  }
}
