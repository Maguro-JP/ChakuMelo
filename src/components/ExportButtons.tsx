import { useId, type ReactNode } from 'react';
import type { AudioFormat, ExportProgress } from '../hooks/useExporter';
import type { PlayerSource } from '../hooks/usePlayer';
import { ActionButton } from './ActionButton';
import { RINGTONE_GUIDE_ID } from './Guide';

/** パソコンから入れるときに、iPhone が着信音として受け付ける長さ */
export const IPHONE_MAX_SECONDS = 40;
/** iPhone だけで設定できる長さ。30秒ちょうどは断られることがあるので、余裕を見る */
const IPHONE_DIRECT_SECONDS = 29;

const FORMATS: readonly { format: AudioFormat; label: string }[] = [
  { format: 'm4r', label: 'iPhone 用（M4R）' },
  { format: 'mp3', label: 'Android 用（MP3）' },
  { format: 'wav', label: 'WAV' },
];

type Props = {
  source: PlayerSource;
  seconds: number;
  /** 長すぎるときに、どうすれば短くなるか */
  shortenHint: string;
  progress: ExportProgress | null;
  disabled?: boolean;
  onExport: (format: AudioFormat) => void;
  /** 音声のほかに並べるボタン */
  children?: ReactNode;
};

export function ExportButtons(props: Props) {
  const { source, seconds, shortenHint, progress, disabled = false, onExport, children } = props;
  const hintId = useId();
  const tooLong = seconds > IPHONE_MAX_SECONDS;
  const ours = progress?.source === source ? progress : null;
  return (
    <div className="export">
      <h3>書き出す</h3>
      <div className="export-buttons">
        {FORMATS.map(({ format, label }) => (
          <ActionButton
            key={format}
            className={`button${format === 'm4r' ? ' primary' : ''}`}
            blocked={disabled || progress !== null || (format === 'm4r' && tooLong)}
            aria-describedby={format === 'm4r' ? hintId : undefined}
            onClick={() => onExport(format)}
          >
            {ours?.format === format ? '書き出し中…' : label}
          </ActionButton>
        ))}
        {children}
      </div>
      <div className="export-messages">
        <p role="status">{ours && `${ours.message}…`}</p>
        {ours?.loaded !== undefined && (
          <progress aria-label="変換エンジンの読み込み" value={ours.loaded} />
        )}
        <p id={hintId}>
          {tooLong
            ? `iPhone の着信音は ${IPHONE_MAX_SECONDS} 秒までです。${shortenHint}`
            : seconds > IPHONE_DIRECT_SECONDS &&
              `${IPHONE_DIRECT_SECONDS} 秒を超える着信音は、パソコンから iPhone に入れます。iPhone だけで設定するなら、${shortenHint}`}
        </p>
        <p className="export-guide">
          書き出した後の手順は、<a href={`#${RINGTONE_GUIDE_ID}`}>着信音に設定する</a>にあります。
        </p>
      </div>
    </div>
  );
}
