import { useEffect, useEffectEvent, useRef } from 'react';
import { usePlaybackFrame, type Listening } from '../hooks/usePlayer';

type Props = {
  listening: Listening;
  /** 鳴らし始める位置。止まっている間は、この値を出しておく */
  from?: number;
  to: number;
  /** 読み上げで、to の前に付ける言葉 */
  label: string;
};

/** 携帯の液晶に見立てた時間の表示。再生中は、いま鳴っている位置を出す */
export function TimeDisplay({ listening, from = 0, to, label }: Props) {
  const { active, playback } = listening;
  const position = useRef<HTMLSpanElement>(null);
  const show = (elapsedSeconds: number) => {
    if (!position.current) return;
    position.current.textContent = Math.min(from + elapsedSeconds, to).toFixed(1);
  };
  const showStart = useEffectEvent(() => show(0));
  useEffect(() => {
    if (!playback) showStart();
  }, [playback, from, to]);
  usePlaybackFrame(playback, show);
  return (
    <div className="time-display">
      <span aria-hidden="true">{playback ? '♪' : '■'}</span>
      <span ref={position} aria-hidden="true" />
      <span aria-hidden="true">/</span>
      <span>
        <span className="visually-hidden">{label} </span>
        {to.toFixed(1)} 秒
      </span>
      {active && !playback && <span className="preparing">準備中…</span>}
    </div>
  );
}
