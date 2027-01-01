import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** 「元に戻す」と「やり直す」のキーを見分ける。Ctrl+Z（Mac は ⌘Z）、Ctrl+Shift+Z、Ctrl+Y */
export function undoKeyOf(press: KeyPress): 'undo' | 'redo' | null {
  if (!(press.ctrlKey || press.metaKey) || press.altKey) return null;
  const key = press.key.toLowerCase();
  if (key === 'z') return press.shiftKey ? 'redo' : 'undo';
  return key === 'y' ? 'redo' : null;
}

/** 文字を打つ欄で使う。打った文字の取り消しは、ブラウザ自身に任せる */
export function leaveUndoToBrowser(event: ReactKeyboardEvent): void {
  if (undoKeyOf(event)) event.stopPropagation();
}
