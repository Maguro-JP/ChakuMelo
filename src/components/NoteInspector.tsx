import { useState } from 'react';
import { pitchName, pitchRangeOf } from '../pitch';
import { DEFAULT_WAVEFORM, stepName } from '../project';
import type { Note, Waveform } from '../types';
import { ActionButton } from './ActionButton';
import { Slider } from './Slider';

/** つまみで変えられる長さ。これより長い音符は、その長さまでを範囲にする */
const USUAL_MAX_LENGTH = 64;

const WAVEFORM_NAMES: Record<Waveform, string> = {
  triangle: '標準（三角波）',
  sine: 'やわらかい（サイン波）',
  square: '電子音（矩形波）',
  sawtooth: '明るい（のこぎり波）',
};

type Props = {
  note: Note;
  steps: number;
  /** すぐ後ろに、複製を置くすき間があるか */
  canDuplicate: boolean;
  /** key は、つまみを動かしている間の変化を1回の取り消しにまとめるための目印 */
  onChange: (patch: Partial<Note>, key: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSpeak: (text: string) => void;
};

/** 選んだ音符の設定 */
export function NoteInspector(props: Props) {
  const { note, steps, canDuplicate, onChange, onDuplicate, onDelete, onSpeak } = props;
  // 動かしている最中に範囲が変わると、つまみが飛ぶ。別の音符を選ぶまで、選んだ時点の範囲を保つ
  const [chosen, setChosen] = useState(note);
  if (chosen.id !== note.id) setChosen(note);
  const pitchRange = pitchRangeOf([chosen, note]);
  const maxLength = Math.max(USUAL_MAX_LENGTH, chosen.length, note.length);
  return (
    <div className="inspector">
      <Slider
        label="音程"
        value={note.pitch}
        min={pitchRange.low}
        max={pitchRange.high}
        format={pitchName}
        nudge={{ by: 1, down: '音程を下げる', up: '音程を上げる', onSpeak }}
        onChange={(pitch) => onChange({ pitch }, 'pitch')}
      />
      <Slider
        label="位置"
        value={note.step}
        min={0}
        max={steps - 1}
        format={stepName}
        nudge={{ by: 1, down: '前へ動かす', up: '後ろへ動かす', onSpeak }}
        onChange={(step) => onChange({ step }, 'step')}
      />
      <Slider
        label="長さ"
        value={note.length}
        min={1}
        max={Math.min(steps - note.step, maxLength)}
        format={(length) => `${length} マス`}
        nudge={{ by: 1, down: '短くする', up: '長くする', onSpeak }}
        onChange={(length) => onChange({ length }, 'length')}
      />
      <Slider
        label="強さ"
        value={Math.round(note.velocity * 100)}
        min={5}
        max={100}
        step={5}
        format={(percent) => `${percent}%`}
        onChange={(percent) => onChange({ velocity: percent / 100 }, 'velocity')}
      />
      <label className="field">
        <span className="field-head">音色</span>
        <select
          value={note.waveform ?? DEFAULT_WAVEFORM}
          onChange={(event) => onChange({ waveform: event.target.value as Waveform }, 'waveform')}
        >
          {Object.entries(WAVEFORM_NAMES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="inspector-actions">
        <ActionButton blocked={!canDuplicate} onClick={onDuplicate}>
          後ろに複製
        </ActionButton>
        <ActionButton className="button danger" onClick={onDelete}>
          削除
        </ActionButton>
      </div>
    </div>
  );
}
