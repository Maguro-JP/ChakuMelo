/** 同じ目印の編集がこの時間内に続いたら、1回分の取り消しにまとめる */
const MERGE_WINDOW_MS = 1000;
const MAX_ENTRIES = 100;

export type Merge = { key: string; at: number };

export type History<T> = {
  past: readonly T[];
  present: T;
  future: readonly T[];
  lastMerge: Merge | null;
};

export const createHistory = <T>(present: T, past: readonly T[] = []): History<T> => ({
  past,
  present,
  future: [],
  lastMerge: null,
});

/**
 * 編集を記録する。merge を渡すと、つまみを動かしている間の細かい変化を1回分にまとめる。
 * まとめている間は、動かし始めたときの状態に change をかけ直す。途中で通り過ぎた値は残らない。
 */
export function pushHistory<T>(
  history: History<T>,
  change: (state: T) => T,
  merge: Merge | null = null,
): History<T> {
  const { past, present, lastMerge } = history;
  const continues =
    merge !== null &&
    lastMerge !== null &&
    merge.key === lastMerge.key &&
    merge.at - lastMerge.at < MERGE_WINDOW_MS;
  const steps = continues ? past : [...past, present].slice(-MAX_ENTRIES);
  return { past: steps, present: change(steps[steps.length - 1]), future: [], lastMerge: merge };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    lastMerge: null,
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...future] = history.future;
  if (next === undefined) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future,
    lastMerge: null,
  };
}
