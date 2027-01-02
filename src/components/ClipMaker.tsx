import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { clipLimits, clipSeconds, moveEnd, moveStart, parseSeconds, renderClip } from '../clip';
import type { ClipSettings } from '../clip';
import { toFileName, withoutExtension } from '../download';
import { useClip, type Clip } from '../hooks/useClip';
import type { ExportJob, ExportProgress } from '../hooks/useExporter';
import { redoneMessage, undoneMessage } from '../hooks/useHistory';
import type { Notices } from '../hooks/useNotice';
import type { Listening } from '../hooks/usePlayer';
import { useRecorder } from '../hooks/useRecorder';
import type { Samples } from '../types';
import { undoKeyOf } from '../undoKey';
import { ActionButton } from './ActionButton';
import { ExportButtons } from './ExportButtons';
import { FileButton } from './FileButton';
import { HistoryButtons } from './HistoryButtons';
import { NumberField } from './NumberField';
import { Recorder } from './Recorder';
import { Slider } from './Slider';
import { TimeDisplay } from './TimeDisplay';

const MAX_FADE_SECONDS = 2;
/** 耳で確かめながら詰めるときに、1回押して動かす幅 */
const NUDGE_SECONDS = 0.1;

type Props = {
  notices: Notices;
  listening: Listening;
  progress: ExportProgress | null;
  onPlay: (render: () => Samples) => void;
  onStop: () => void;
  onExport: (job: ExportJob) => void;
};
type ClipMakerProps = Props & {
  /** 鳴っている試聴を、メロディも含めて止める */
  onSilence: () => void;
  onSaveFile: (file: Blob, filename: string, hint: string) => void;
};

export function ClipMaker({ notices, onSilence, onSaveFile, ...editorProps }: ClipMakerProps) {
  const { notify, reportError, dismiss, speak } = notices;
  const section = useRef<HTMLElement>(null);
  const history = useClip({
    onLoad: (text, replaced) =>
      notify({ tone: 'info', text, onUndo: replaced ? backToPreviousFile : undefined }),
    onError: reportError,
  });
  const { clip, loading, remembered, canUndo, canRedo } = history;
  const focusSection = () => section.current?.focus({ preventScroll: true });
  const recorder = useRecorder({
    onRecorded: (file) => {
      // 録音の欄は、押したボタンごと消える。時間切れで終わったときは、ほかの欄での作業を邪魔しない
      const recorderArea = section.current?.querySelector('.recorder');
      if (recorderArea?.contains(document.activeElement)) focusSection();
      void history.load(file, true);
    },
    onError: reportError,
  });
  const saveRecording = (file: File) => {
    onSaveFile(file, file.name, '音声ファイルとして選ぶと、続きから始められます。');
    history.markSaved(file);
  };

  const atRisk = history.hasUnsaved || recorder.phase === 'recording';
  useEffect(() => {
    if (!atRisk) return;
    const askBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', askBeforeLeaving);
    return () => window.removeEventListener('beforeunload', askBeforeLeaving);
  }, [atRisk]);

  const undo = () => {
    dismiss();
    history.undo();
    speak(undoneMessage(canUndo));
  };
  const redo = () => {
    dismiss();
    history.redo();
    speak(redoneMessage(canRedo));
  };
  const backToPreviousFile = () => {
    dismiss();
    history.undo();
    speak(undoneMessage(true));
    // 押したボタンはお知らせごと消える
    focusSection();
  };
  const handleShortcut = (event: KeyboardEvent) => {
    const key = undoKeyOf(event);
    if (!key) return;
    // ここで受けないと、ブラウザが最後に文字を打った欄（見えていない曲名など）を元に戻してしまう
    event.preventDefault();
    if (key === 'undo') undo();
    else redo();
  };

  // 別の音声に替わったら、前の音声を鳴らし続けない
  const leaveFile = useEffectEvent(() => editorProps.onStop());
  useEffect(() => leaveFile(), [clip?.buffer]);

  return (
    <section
      className="panel"
      id="clip"
      ref={section}
      tabIndex={-1}
      aria-labelledby="clip-heading"
      onKeyDown={handleShortcut}
    >
      <div className="panel-heading">
        <h2 id="clip-heading">録音や音声ファイルから作る</h2>
        <p>
          マイクやライン入力で録音した音か、手持ちの音声ファイルから、使いたいところだけを切り出します。音は外部に送られません。
        </p>
        <div className="clip-sources">
          <ActionButton
            blocked={recorder.phase !== 'closed'}
            onClick={() => {
              dismiss();
              void recorder.open();
            }}
          >
            録音する
          </ActionButton>
          <FileButton
            accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.webm"
            onSelect={(file) => void history.load(file)}
          >
            {loading ? '読み込んでいます…' : clip ? '別のファイルを選ぶ' : '音声ファイルを選ぶ'}
          </FileButton>
        </div>
      </div>
      {recorder.phase !== 'closed' && (
        <Recorder
          recorder={recorder}
          // 鳴らしたままだと、スピーカーの音まで録音に入る
          onStart={onSilence}
          onCancel={() => {
            recorder.close();
            focusSection();
          }}
        />
      )}
      {clip && (
        <ClipEditor
          clip={clip}
          historyButtons={
            <HistoryButtons
              label="切り出しの取り消し"
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={undo}
              onRedo={redo}
            />
          }
          onChange={(change, key) => {
            // お知らせの「元に戻す」は、直前の操作だけが対象
            dismiss();
            history.edit(change, key);
          }}
          onUnreadable={(text) => notify({ tone: 'info', text })}
          onSpeak={speak}
          {...editorProps}
        />
      )}
      {history.unreadable && (
        <RecordingStatus
          text="読み込めなかった録音があります。ファイルに保存すると、ほかのアプリで開けることがあります。"
          onSave={() => history.unreadable && saveRecording(history.unreadable)}
        />
      )}
      {clip?.recorded && (
        <RecordingStatus
          text={
            history.isSaved(clip.file)
              ? '録音はファイルに保存しました。「別のファイルを選ぶ」で選ぶと、続きから始められます。'
              : '録音は、このブラウザに自動では残りません。取り直して戻れるのも、直前の5つまでです。残したいときは、保存しておいてください。'
          }
          onSave={() => saveRecording(clip.file)}
        />
      )}
      {clip && !clip.recorded && (
        <p className="draft-status">
          {remembered
            ? '選んだ範囲は、このブラウザに自動で残ります。続きから始めるときは、同じ音声ファイルを選び直してください。'
            : 'このブラウザでは、選んだ範囲を残せません。ページを閉じる前に書き出してください。'}
        </p>
      )}
    </section>
  );
}

function RecordingStatus({ text, onSave }: { text: string; onSave: () => void }) {
  return (
    <div className="recording-status">
      <p>{text}</p>
      <ActionButton onClick={onSave}>録音を保存</ActionButton>
    </div>
  );
}

type EditorProps = Omit<Props, 'notices'> & {
  clip: Clip;
  historyButtons: ReactNode;
  /** key が同じ変化は、続く間1回の取り消しにまとめる */
  onChange: (change: (settings: ClipSettings) => ClipSettings, key?: string) => void;
  onUnreadable: (message: string) => void;
  onSpeak: (text: string) => void;
};

const formatSeconds = (seconds: number) => `${seconds.toFixed(2)} 秒`;
const formatPercent = (percent: number) => `${percent}%`;

function ClipEditor(props: EditorProps) {
  const { clip, historyButtons, listening, progress } = props;
  const { onChange, onPlay, onStop, onExport, onUnreadable, onSpeak } = props;
  const { file, buffer, settings } = clip;
  const { start, end, fadeIn, fadeOut, volume, normalize } = settings;
  const { duration } = buffer;
  const name = withoutExtension(file.name);
  const seconds = clipSeconds(settings);
  const maxFade = Math.min(MAX_FADE_SECONDS, seconds);
  const { latestStart, earliestEnd } = clipLimits(duration);
  const overOneMinute = duration > 60;
  const render = () => renderClip(buffer, settings);
  /** 鳴らし始めた時点の範囲。試聴しながら範囲を変えても、鳴っている位置がずれない */
  const [playing, setPlaying] = useState({ start, end });
  const shown = listening.active ? playing : settings;

  const togglePlay = () => {
    if (listening.active) {
      onStop();
      return;
    }
    setPlaying({ start, end });
    onPlay(render);
  };

  const edge = (
    label: string,
    value: number,
    [min, max]: [number, number],
    move: typeof moveStart,
  ) => {
    const change = (next: number) =>
      onChange((current) => ({ ...current, ...move(current, next, duration) }), label);
    return (
      <Slider
        label={label}
        value={value}
        min={min}
        max={max}
        step={0.01}
        format={formatSeconds}
        nudge={{
          by: NUDGE_SECONDS,
          down: `${label}を早める`,
          up: `${label}を遅らせる`,
          onSpeak,
        }}
        onChange={change}
      >
        <span className="field-value">
          <NumberField
            label={`${label}の秒数`}
            value={value}
            min={min}
            max={max}
            decimals={2}
            // 数字だけのキーボードには「:」が無い
            inputMode={overOneMinute ? 'text' : 'decimal'}
            parse={parseSeconds}
            example="72.5 や 1:12.5"
            onUnreadable={onUnreadable}
            onChange={change}
          />
          秒
        </span>
      </Slider>
    );
  };
  const fade = (label: string, value: number, key: 'fadeIn' | 'fadeOut') => (
    <Slider
      label={label}
      value={Math.min(value, maxFade)}
      min={0}
      max={maxFade}
      step={0.05}
      format={formatSeconds}
      onChange={(next) => onChange((current) => ({ ...current, [key]: next }), key)}
    />
  );

  return (
    <div>
      <div className="clip-name">
        <p>
          <strong>{name}</strong>
          <span>全体 {formatSeconds(duration)}</span>
        </p>
        {historyButtons}
      </div>
      <div className="clip-range">
        {edge('開始', start, [0, latestStart], moveStart)}
        {edge('終了', end, [earliestEnd, duration], moveEnd)}
      </div>
      {overOneMinute && (
        <p className="clip-hint">秒数は、72.5 のほかに 1:12.5（1分12.5秒）とも打てます。</p>
      )}
      <div className="clip-options">
        {fade('だんだん大きく（フェードイン）', fadeIn, 'fadeIn')}
        {fade('だんだん小さく（フェードアウト）', fadeOut, 'fadeOut')}
        <Slider
          label="音量"
          value={Math.round(volume * 100)}
          min={0}
          max={normalize ? 100 : 200}
          step={5}
          format={formatPercent}
          onChange={(percent) =>
            onChange((current) => ({ ...current, volume: percent / 100 }), 'volume')
          }
        />
        <label className="check-field">
          <input
            type="checkbox"
            checked={normalize}
            onChange={(event) => {
              const { checked } = event.target;
              onChange((current) => ({
                ...current,
                normalize: checked,
                // そろえた後に 100% を超えて上げると、必ず音が割れる
                volume: checked ? Math.min(current.volume, 1) : current.volume,
              }));
            }}
          />
          小さい音源を自動で大きくする
        </label>
      </div>
      <div className="listen">
        <TimeDisplay
          listening={listening}
          from={shown.start}
          to={shown.end}
          label="切り出しの終わり"
        />
        <ActionButton className="button primary" onClick={togglePlay}>
          {listening.active ? '■ 停止' : `▶ 選んだ ${formatSeconds(seconds)}を試聴`}
        </ActionButton>
      </div>
      <ExportButtons
        source="clip"
        seconds={seconds}
        shortenHint="開始と終了の間を短くしてください。"
        progress={progress}
        onExport={(format) =>
          onExport({
            source: 'clip',
            format,
            // 元のファイルと同じ名前だと、どちらが切り出したものか分からなくなる
            name: `${toFileName(name, 'audio')}-ringtone`,
            render,
          })
        }
      />
    </div>
  );
}
