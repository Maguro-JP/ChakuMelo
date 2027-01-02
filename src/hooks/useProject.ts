import { useEffect, useState } from 'react';
import { DRAFT_KEY, loadDraft, saveDraft, type Draft } from '../draft';
import { createHistory } from '../history';
import { createDemoProject } from '../project';
import type { Project } from '../types';
import { useAutoSave } from './useAutoSave';
import { useHistory } from './useHistory';

/** songKey は、別の曲に差し替えるたびに変わる。元に戻したときも一緒に戻る */
type Entry = Draft & { songKey: number };

/** saved: この曲が残る。elsewhere: 別のタブの曲だけが残る。unavailable: 残せない */
export type DraftStatus = 'saved' | 'elsewhere' | 'unavailable';

/** 編集のたびに下書きを残す */
function useDraftSaving(draft: Draft, first: DraftStatus): DraftStatus {
  const [status, setStatus] = useState(first);
  useAutoSave(draft.project, () => setStatus(saveDraft(draft) ? 'saved' : 'unavailable'));
  useEffect(() => {
    // storage イベントは、ほかのタブが書き込んだときだけ届く
    const onOtherTab = (event: StorageEvent) => {
      if (event.key === DRAFT_KEY) setStatus('elsewhere');
    };
    window.addEventListener('storage', onOtherTab);
    return () => window.removeEventListener('storage', onOtherTab);
  }, []);
  return status;
}

export function useProject() {
  const [draft] = useState(loadDraft);
  const { history, edit, ...rest } = useHistory<Entry>(() => {
    const replaced = draft?.replaced ?? null;
    return createHistory<Entry>(
      {
        project: draft?.project ?? createDemoProject(),
        edited: draft?.edited ?? false,
        replaced,
        songKey: 1,
      },
      replaced ? [{ project: replaced, edited: true, replaced: null, songKey: 0 }] : [],
    );
  });
  const { past, present, future } = history;
  const { project, songKey, edited } = present;
  // 「元に戻す」で前の曲に戻っている間は、差し替えた後の曲のほうを残す
  const undone = future.filter((entry) => entry.edited && entry.songKey !== songKey).at(-1);
  const replaced = present.replaced ?? undone?.project ?? null;
  return {
    ...rest,
    project,
    songKey,
    /** 次の「元に戻す」で、差し替える前の曲に戻るか */
    undoSwapsSong: past.length > 0 && past[past.length - 1].songKey !== songKey,
    draftStatus: useDraftSaving(
      { project, edited, replaced },
      draft?.elsewhere ? 'elsewhere' : 'saved',
    ),
    edit: (change: (project: Project) => Project, mergeKey?: string) =>
      edit((entry) => ({ ...entry, project: change(entry.project), edited: true }), mergeKey),
    /** 曲を差し替える。前の曲は undo で戻せる */
    open: (next: Project) =>
      edit((entry) => ({
        project: next,
        edited: false,
        replaced: entry.edited ? entry.project : entry.replaced,
        songKey: entry.songKey + 1,
      })),
  };
}
