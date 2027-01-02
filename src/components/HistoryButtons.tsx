import { ActionButton } from './ActionButton';

type Props = {
  /** 何を戻すボタンか。画面に2組あるので、読み上げで区別できるようにする */
  label: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

export function HistoryButtons({ label, canUndo, canRedo, onUndo, onRedo }: Props) {
  return (
    <div className="history-buttons" role="group" aria-label={label}>
      <ActionButton onClick={onUndo} blocked={!canUndo}>
        元に戻す
      </ActionButton>
      <ActionButton onClick={onRedo} blocked={!canRedo}>
        やり直す
      </ActionButton>
    </div>
  );
}
