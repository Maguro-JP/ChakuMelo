import { useId, useRef, type ReactNode } from 'react';
import { ActionButton } from './ActionButton';

/** 指がこれだけ横に動いたら、画面を送るのではなく、つまみを動かしているとみなす */
const SLIDE_PX = 8;

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** 値の書き方。画面に出し、読み上げにも使う */
  format: (value: number) => string;
  /** 値の表示を、入力欄などに差し替えるとき */
  children?: ReactNode;
  /** 両端の −/＋ で動かす幅と、その読み上げ。つまみでは狙えない細かい調整に使う */
  nudge?: { by: number; down: string; up: string; onSpeak: (text: string) => void };
  onChange: (value: number) => void;
};

export function Slider(props: Props) {
  const { label, value, min, max, step = 1, format, children, nudge, onChange } = props;
  const id = useId();

  /**
   * 指で触れてから、つまみを動かす操作だと分かるまでの間、変わった値を預かっておく。
   * ブラウザは触れただけで値を変えるので、そのままでは画面を縦に送っただけで曲が変わる。
   */
  const touch = useRef<{ x: number; pending: number | null } | null>(null);
  const settle = (accepted: boolean) => {
    const pending = touch.current?.pending ?? null;
    touch.current = null;
    if (accepted && pending !== null) onChange(pending);
  };

  const nudgeButton = (sign: '−' | '＋') => {
    if (!nudge) return null;
    const down = sign === '−';
    const to = down ? Math.max(min, value - nudge.by) : Math.min(max, value + nudge.by);
    return (
      <ActionButton
        className="nudge"
        aria-label={down ? nudge.down : nudge.up}
        blocked={to === value}
        onClick={() => {
          onChange(to);
          // フォーカスはボタンに残るので、つまみの値が変わっても読み上げられない
          nudge.onSpeak(format(to));
        }}
      >
        {sign}
      </ActionButton>
    );
  };
  return (
    <div className="field">
      <div className="field-head">
        <label htmlFor={id}>{label}</label>
        {children ?? <span className="field-value">{format(value)}</span>}
      </div>
      <div className="slider">
        {nudgeButton('−')}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={format(value)}
          onPointerDown={(event) => {
            if (event.pointerType === 'touch') touch.current = { x: event.clientX, pending: null };
          }}
          onPointerMove={(event) => {
            const start = touch.current;
            if (start && Math.abs(event.clientX - start.x) >= SLIDE_PX) settle(true);
          }}
          onPointerUp={() => settle(true)}
          // 画面を送り始めると、ブラウザがこのイベントで操作を打ち切る
          onPointerCancel={() => settle(false)}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (touch.current) touch.current.pending = next;
            else onChange(next);
          }}
        />
        {nudgeButton('＋')}
      </div>
    </div>
  );
}
