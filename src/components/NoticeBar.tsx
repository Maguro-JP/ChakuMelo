import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Notice } from '../hooks/useNotice';

/** 読み終えるのに足りる長さ。失敗のお知らせは、次の操作をするか閉じるまで残す */
const INFO_DURATION_MS = 8000;

type MessageProps = { notice: Notice; onDismiss: () => void };

function Message({ notice, onDismiss }: MessageProps) {
  // 読んでいる途中や、押そうとしている間に消さない
  const [held, setHeld] = useState(false);
  const expire = useEffectEvent(onDismiss);
  useEffect(() => {
    if (notice.tone === 'error' || held) return;
    const timer = window.setTimeout(() => expire(), INFO_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [notice.tone, held]);

  const cameFrom = useRef<HTMLElement | null>(null);
  const close = () => {
    onDismiss();
    cameFrom.current?.focus({ preventScroll: true });
  };
  return (
    <div
      className={`notice ${notice.tone}`}
      onPointerEnter={(event) => {
        // 指は「乗せたまま読む」ことが無い。触れるたびに延ばすと、いつまでも消えない
        if (event.pointerType !== 'touch') setHeld(true);
      }}
      onPointerLeave={() => setHeld(false)}
      onFocus={(event) => {
        setHeld(true);
        const from = event.relatedTarget;
        if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
          cameFrom.current = from;
        }
      }}
      onBlur={() => setHeld(false)}
    >
      <p>{notice.text}</p>
      {notice.onUndo && (
        <button type="button" className="button" onClick={notice.onUndo}>
          元に戻す
        </button>
      )}
      <button type="button" className="notice-close" aria-label="お知らせを閉じる" onClick={close}>
        ×
      </button>
    </div>
  );
}

type Props = Omit<MessageProps, 'notice'> & {
  notice: Notice | null;
  /** 画面には出さず、読み上げソフトにだけ伝える文 */
  spoken: string;
};

/**
 * 画面の端に出すお知らせ。操作を止めないので、alert の代わりに使う。
 * 読み上げソフトは、先に置いてある枠に中身が入ったときだけ読む。そのため枠は常に出しておく。
 */
export function NoticeBar({ notice, spoken, onDismiss }: Props) {
  const message = notice && <Message key={notice.id} notice={notice} onDismiss={onDismiss} />;
  return (
    <div className="notice-area">
      <div role="status">{notice?.tone === 'info' && message}</div>
      <div role="alert">{notice?.tone === 'error' && message}</div>
      <p className="visually-hidden" aria-live="polite">
        {spoken}
      </p>
    </div>
  );
}
