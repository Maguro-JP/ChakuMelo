import { useState } from 'react';
import { pushHistory, redo, undo, type History } from '../history';

/** 「元に戻す」と「やり直す」のできる状態。曲と、音声の切り出しで使う */
export function useHistory<T>(init: () => History<T>) {
  const [history, setHistory] = useState(init);
  return {
    history,
    setHistory,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    /** mergeKey が同じ編集が続く間は、1回分の取り消しにまとめる */
    edit: (change: (state: T) => T, mergeKey: string | null = null) => {
      const merge = mergeKey === null ? null : { key: mergeKey, at: Date.now() };
      setHistory((current) => pushHistory(current, change, merge));
    },
    undo: () => setHistory(undo),
    redo: () => setHistory(redo),
  };
}

/** 画面を見れば分かる結果を、読み上げソフトには言葉で伝える */
export const undoneMessage = (canUndo: boolean) =>
  canUndo ? '元に戻しました' : 'これより前には戻せません';
export const redoneMessage = (canRedo: boolean) =>
  canRedo ? 'やり直しました' : 'やり直せる操作はありません';
