import { parseProject } from './project';
import type { Project } from './types';

export const DRAFT_KEY = 'chakumelo.draft';

export type Draft = {
  project: Project;
  /** 利用者が手を入れたか。開いただけのサンプルは、次の曲に差し替えるときに残さなくてよい */
  edited: boolean;
  /** 差し替える前に作っていた曲。閉じて開き直した後も戻れるように、一緒に残す */
  replaced: Project | null;
};

type DraftStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * 下書きの置き場所。タブごとの控えを先に見る。
 * 全体の控えだけだと、2つのタブで別の曲を作っているとき、再読み込みで相手の曲に入れ替わる。
 * 使えない設定では、参照しただけで例外になる。そのため関数にして、使う直前に取り出す。
 */
const PLACES: readonly (() => DraftStorage)[] = [() => sessionStorage, () => localStorage];

const attempt = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch {
    return null;
  }
};

function parseDraft(text: string): Draft | null {
  const data = attempt(() => JSON.parse(text) as Partial<Record<keyof Draft, unknown>>);
  const project = attempt(() => parseProject(data?.project));
  return (
    project && {
      project,
      edited: data?.edited !== false,
      replaced: attempt(() => parseProject(data?.replaced)),
    }
  );
}

/**
 * 前回の続き。無いとき、壊れているとき、保存領域が使えないときは null。
 * elsewhere は、別のタブの曲が後から残されていて、閉じるとそちらだけが残る状態か。
 */
export function loadDraft(places = PLACES): (Draft & { elsewhere: boolean }) | null {
  const texts = places.map((place) => attempt(() => place().getItem(DRAFT_KEY)));
  const lasting = texts.at(-1) ?? null;
  for (const text of texts) {
    const draft = text === null ? null : parseDraft(text);
    if (draft) return { ...draft, elsewhere: lasting !== null && lasting !== text };
  }
  return null;
}

/**
 * タブを閉じても残る場所（places の最後）に保存できたかを返す。
 * プライベートブラウズや容量切れでは、保存できないことがある。
 */
export function saveDraft(draft: Draft, places = PLACES): boolean {
  const text = JSON.stringify(draft);
  let saved = false;
  for (const place of places) {
    try {
      place().setItem(DRAFT_KEY, text);
      saved = true;
    } catch {
      saved = false;
    }
  }
  return saved;
}
