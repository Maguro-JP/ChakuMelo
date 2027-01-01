import { useState, type ComponentProps } from 'react';
import { quoted } from '../quoted';
import { leaveUndoToBrowser } from '../undoKey';

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  decimals?: number;
  inputMode?: ComponentProps<'input'>['inputMode'];
  /** 打ち込まれた文字を数にする。読めないときは NaN を返す */
  parse?: (text: string) => number;
  /** 読めなかったときに見せる、打ち方の例 */
  example: string;
  onUnreadable: (message: string) => void;
  onChange: (value: number) => void;
};

/**
 * 直接打ち込める数値欄。入力の途中では確定せず、Enter を押すか欄を離れたときに範囲内へ収める。
 * 日本語入力のままでも打てるように、全角の数字は半角に直す。
 */
export function NumberField(props: Props) {
  const { label, value, min, max, decimals = 0, inputMode = 'numeric' } = props;
  const { parse = Number, example, onUnreadable, onChange } = props;
  const [typing, setTyping] = useState<string | null>(null);
  const commit = () => {
    if (typing === null) return;
    setTyping(null);
    const text = typing.normalize('NFKC').trim();
    if (text === '') return;
    const number = parse(text);
    if (!Number.isFinite(number)) {
      onUnreadable(
        `${quoted(text)}は読めないので、元の値に戻しました。${example} のように打ってください。`,
      );
      return;
    }
    const next = Math.max(min, Math.min(max, Number(number.toFixed(decimals))));
    // 同じ値を伝えると、見た目の変わらない「元に戻す」が1回分増える
    if (next !== value) onChange(next);
  };
  return (
    <input
      className="number-field"
      type="text"
      inputMode={inputMode}
      aria-label={label}
      value={typing ?? value.toFixed(decimals)}
      onChange={(event) => setTyping(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter') commit();
        if (event.key === 'Escape') setTyping(null);
        if (typing !== null) leaveUndoToBrowser(event);
      }}
    />
  );
}
