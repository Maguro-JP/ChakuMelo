import { useEffect, useEffectEvent, useRef } from 'react';

const SAVE_DELAY_MS = 400;

/**
 * value が変わったら、少し待ってから保存する。
 * 最初の値では保存しない。開いただけで、別のタブが残したものを古い内容で上書きしないため。
 */
export function useAutoSave<T>(value: T, save: (value: T) => void): void {
  const stored = useRef(value);
  const saveChange = useEffectEvent(() => {
    if (stored.current === value) return;
    stored.current = value;
    save(value);
  });
  useEffect(() => {
    const run = () => saveChange();
    const timer = window.setTimeout(run, SAVE_DELAY_MS);
    // 待っている間にページを閉じても失わないようにする
    window.addEventListener('pagehide', run);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', run);
    };
  }, [value]);
}
