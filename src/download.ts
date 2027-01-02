/** iOS Safari は保存の確認を挟むため、押すまでデータを残しておく必要がある */
const KEEP_BLOB_MS = 60_000;
const MAX_NAME_LENGTH = 60;

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), KEEP_BLOB_MS);
}

/** 「song.v1.mp3」→「song.v1」。最後の拡張子だけを外す */
export const withoutExtension = (filename: string) => filename.replace(/(.)\.[^.]+$/, '$1');

/**
 * 曲名を、どの OS でも保存できるファイル名にする。拡張子は含めない。
 * ブラウザに任せると黙って書き換えられ、お知らせに出した名前と食い違う。
 */
export function toFileName(name: string, fallback: string): string {
  const safe = name
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, '_')
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');
  return [...safe].slice(0, MAX_NAME_LENGTH).join('') || fallback;
}
