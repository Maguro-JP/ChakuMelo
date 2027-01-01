import type { ReactNode } from 'react';

type Props = {
  accept: string;
  onSelect: (file: File) => void;
  children: ReactNode;
};

/** 見た目はボタン、中身は本物のファイル選択欄。キーボードでも選べる */
export function FileButton({ accept, onSelect, children }: Props) {
  return (
    <label className="button file-button">
      {children}
      <input
        type="file"
        accept={accept}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // 空に戻しておかないと、同じファイルを選び直したときに反応しない
          event.target.value = '';
          if (file) onSelect(file);
        }}
      />
    </label>
  );
}
