import type { Listening } from '../hooks/usePlayer';
import { MAX_BARS, MAX_BPM, MIN_BPM, projectSeconds } from '../project';
import type { Project } from '../types';
import { leaveUndoToBrowser } from '../undoKey';
import { ActionButton } from './ActionButton';
import { NumberField } from './NumberField';
import { TimeDisplay } from './TimeDisplay';

const BPM_STEP = 5;

type Props = {
  project: Project;
  listening: Listening;
  canPlay: boolean;
  onChange: (patch: Partial<Project>, key: string) => void;
  onTogglePlay: () => void;
  onUnreadable: (message: string) => void;
  onSpeak: (text: string) => void;
};

export function ProjectControls(props: Props) {
  const { project, listening, canPlay, onChange, onTogglePlay, onUnreadable, onSpeak } = props;
  const setBpm = (bpm: number) => onChange({ bpm }, 'bpm');
  const nudgeBpm = (by: number) => {
    const bpm = Math.max(MIN_BPM, Math.min(MAX_BPM, project.bpm + by));
    setBpm(bpm);
    onSpeak(`テンポ ${bpm}`);
  };
  return (
    <div className="controls">
      <label className="field name-field">
        <span className="field-head">曲名</span>
        <input
          type="text"
          value={project.name}
          placeholder="曲名"
          onKeyDown={leaveUndoToBrowser}
          onChange={(event) => onChange({ name: event.target.value }, 'name')}
        />
      </label>
      <div className="field">
        <span className="field-head">テンポ（1分間の拍数）</span>
        <div className="stepper">
          <ActionButton
            className="nudge"
            aria-label={`テンポを ${BPM_STEP} 下げる`}
            blocked={project.bpm <= MIN_BPM}
            onClick={() => nudgeBpm(-BPM_STEP)}
          >
            −
          </ActionButton>
          <NumberField
            label="テンポ"
            value={project.bpm}
            min={MIN_BPM}
            max={MAX_BPM}
            example="120"
            onUnreadable={onUnreadable}
            onChange={setBpm}
          />
          <ActionButton
            className="nudge"
            aria-label={`テンポを ${BPM_STEP} 上げる`}
            blocked={project.bpm >= MAX_BPM}
            onClick={() => nudgeBpm(BPM_STEP)}
          >
            ＋
          </ActionButton>
        </div>
      </div>
      <label className="field">
        <span className="field-head">曲の長さ</span>
        <select
          value={project.bars}
          onChange={(event) => onChange({ bars: Number(event.target.value) }, 'bars')}
        >
          {Array.from({ length: MAX_BARS }, (_, index) => (
            <option key={index} value={index + 1}>
              {index + 1} 小節
            </option>
          ))}
        </select>
      </label>
      <div className="listen">
        <TimeDisplay listening={listening} to={projectSeconds(project)} label="曲の長さ" />
        <ActionButton
          className="button primary"
          blocked={!listening.active && !canPlay}
          onClick={onTogglePlay}
        >
          {listening.active ? '■ 停止' : '▶ 試聴する'}
        </ActionButton>
      </div>
    </div>
  );
}
