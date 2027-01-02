import type { ComponentProps } from 'react';

type Props = Omit<ComponentProps<'button'>, 'type' | 'disabled'> & { blocked?: boolean };

/**
 * 押せない間も、フォーカスを受け取れるボタン。
 * disabled にすると、押した直後に押せなくなったときにフォーカスが外れ、
 * キーボードの操作がページの先頭からやり直しになる。
 */
export function ActionButton({ blocked = false, onClick, className = 'button', ...rest }: Props) {
  return (
    <button
      {...rest}
      type="button"
      className={className}
      aria-disabled={blocked}
      onClick={blocked ? undefined : onClick}
    />
  );
}
