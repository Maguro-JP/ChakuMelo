const MAX_LENGTH = 30;
const TAIL_LENGTH = 8;

/** お知らせに入れる名前。長い名前でお知らせが画面を覆わないように、途中を省く */
export function quoted(name: string): string {
  const chars = [...name];
  if (chars.length <= MAX_LENGTH) return `「${name}」`;
  const head = chars.slice(0, MAX_LENGTH - TAIL_LENGTH - 1).join('');
  return `「${head}…${chars.slice(-TAIL_LENGTH).join('')}」`;
}
