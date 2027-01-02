import { useRef, useState } from 'react';

type NoticeContent = {
  tone: 'info' | 'error';
  text: string;
  /** 渡すと、お知らせに「元に戻す」が付く */
  onUndo?: () => void;
};
/** id は、同じ文のお知らせが続いても新しいものとして扱うための番号 */
export type Notice = NoticeContent & { id: number };
export type Notices = ReturnType<typeof useNotice>;

export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [spoken, setSpoken] = useState('');
  const count = useRef(0);
  const notify = (content: NoticeContent) => {
    count.current += 1;
    setNotice({ ...content, id: count.current });
  };
  return {
    notice,
    notify,
    reportError: (text: string, error?: unknown) => {
      if (error !== undefined) console.error(error);
      notify({ tone: 'error', text });
    },
    dismiss: () => setNotice(null),
    spoken,
    /**
     * 見れば分かる結果を、読み上げソフトにだけ伝える。
     * 同じ文が続くと読まれないので、見えない空白を足して違う文にする。
     */
    speak: (text: string) => setSpoken((last) => (last === text ? `${text}\u00a0` : text)),
  };
}
