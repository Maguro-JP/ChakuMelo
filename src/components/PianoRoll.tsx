import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { HOME_PITCH, useRollScroll } from '../hooks/useRollScroll';
import { isBlackKey, isOctaveStart, pitchesFromHigh, pitchName, pitchRangeOf } from '../pitch';
import type { Playback } from '../playback';
import { cellName, covers, STEPS_PER_BAR, type Cell } from '../project';
import type { Note } from '../types';

type Props = {
  /** 画面に出す音符 */
  notes: Note[];
  bars: number;
  selectedId: string | null;
  /** 曲を差し替えるたびに変わる値 */
  songKey: number;
  /** 曲を試聴している間だけ渡す */
  playback: Playback | null;
  /** 試聴を始めた時点の速さ。途中でテンポを変えても、鳴っている音と線がずれない */
  stepsPerSecond: number;
  /** キーボードの操作を受け取る面。ほかの場所からフォーカスを戻せるように、外から渡す */
  grid: RefObject<HTMLDivElement | null>;
  /** reveal は、利用者がその音符を名指しで選んだか。設定欄を見える所に出す */
  onSelect: (id: string | null, reveal?: boolean) => void;
  onAdd: (cell: Cell) => void;
  onDelete: (note: Note) => void;
  /** 読み上げソフトに伝える */
  onSpeak: (text: string) => void;
};

const OCTAVE = 12;
/** 押してからこれ以上動いて別のマスで離したら、押したのではなく、なぞったとみなす */
const DRAG_PX = 12;

const KEY_MOVES: Record<string, { pitch?: number; step?: number }> = {
  ArrowLeft: { step: -1 },
  ArrowRight: { step: 1 },
  ArrowUp: { pitch: 1 },
  ArrowDown: { pitch: -1 },
  PageUp: { pitch: OCTAVE },
  PageDown: { pitch: -OCTAVE },
  Home: { step: -Infinity },
  End: { step: Infinity },
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** 位置と長さは CSS 変数で渡す。マス目と音符が同じ寸法を使うので、ずれようがない */
const place = (step: number, length: number, row: number) =>
  ({ '--step': step, '--length': length, '--row-index': row }) as CSSProperties;

/** そのマスで、いちばん上に見えている音符。重なったときは、短い音符ほど上に描いている */
const noteAt = (notes: Note[], cell: Cell) =>
  notes
    .filter((note) => covers(note, cell))
    .sort((a, b) => b.length - a.length)
    .at(-1);

export function PianoRoll(props: Props) {
  const { notes, bars, selectedId, songKey, playback, stepsPerSecond, grid } = props;
  const { onSelect, onAdd, onDelete, onSpeak } = props;
  const steps = bars * STEPS_PER_BAR;
  const range = pitchRangeOf(notes);
  const pitches = pitchesFromHigh(range);
  const rowOf = (pitch: number) => range.high - pitch;
  const selected = notes.find((note) => note.id === selectedId);

  const { scroller, playhead } = useRollScroll({
    grid,
    notes,
    selected,
    range,
    steps,
    songKey,
    playback,
    stepsPerSecond,
  });

  const [lastHovered, setHovered] = useState<Cell | null>(null);
  // 小節を縮めたり音域が狭まったりすると、枠の外に取り残される
  const hovered =
    lastHovered && lastHovered.step < steps && pitches.includes(lastHovered.pitch)
      ? lastHovered
      : null;
  /** byKey は、キーボードで動かしたか。そのときだけ、カーソルが見える所まで送る */
  const [lastCursor, setCursor] = useState<Cell & { byKey: boolean }>({
    pitch: HOME_PITCH,
    step: 0,
    byKey: false,
  });
  // 小節を縮めたり音域が狭まったりした後も、カーソルは枠の中に置く
  const cursor: Cell = {
    pitch: clamp(lastCursor.pitch, range.low, range.high),
    step: Math.min(lastCursor.step, steps - 1),
  };
  // カーソルは、選んだ音符から離れない。つまみで動かした後の Delete で、別の音符を消さないため
  if (selected && !covers(selected, cursor)) {
    setCursor({ pitch: selected.pitch, step: selected.step, byKey: false });
  }
  const cursorMark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!lastCursor.byKey) return;
    cursorMark.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [lastCursor]);

  /** 音符があればそれを選び、空いていれば音符を置く */
  const activate = (cell: Cell, note: Note | undefined, byKey: boolean) => {
    setCursor({ ...cell, byKey });
    if (note) onSelect(note.id, true);
    else onAdd(cell);
  };

  const cellOf = (event: MouseEvent<HTMLElement>): Cell => {
    const box = grid.current!.getBoundingClientRect();
    const column = Math.floor(((event.clientX - box.left) / box.width) * steps);
    const row = Math.floor(((event.clientY - box.top) / box.height) * pitches.length);
    return {
      step: clamp(column, 0, steps - 1),
      pitch: pitches[clamp(row, 0, pitches.length - 1)],
    };
  };

  const pressed = useRef<{ cell: Cell; x: number; y: number } | null>(null);
  const handlePointerDown = (event: PointerEvent<HTMLElement>) => {
    pressed.current = { cell: cellOf(event), x: event.clientX, y: event.clientY };
  };
  const handleClick = (event: MouseEvent<HTMLElement>) => {
    if (!pressed.current) return;
    const { cell, x, y } = pressed.current;
    pressed.current = null;
    const note = noteAt(notes, cell);
    const released = cellOf(event);
    const sameCell = released.step === cell.step && released.pitch === cell.pitch;
    const dragged = !sameCell && Math.hypot(event.clientX - x, event.clientY - y) > DRAG_PX;
    // 音符を動かそうとして引っぱった人に、離した場所で音符を増やさない
    if (note || !dragged) activate(cell, note, false);
    // Safari は押しただけではフォーカスを移さない。続けて Delete キーで消せるように移しておく
    grid.current?.focus({ preventScroll: true });
  };

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    const cell = cellOf(event);
    if (cell.step !== hovered?.step || cell.pitch !== hovered.pitch) setHovered(cell);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const move = KEY_MOVES[event.key];
    const note = selected ?? noteAt(notes, cursor);
    if (move) {
      const next: Cell = {
        pitch: clamp(cursor.pitch + (move.pitch ?? 0), range.low, range.high),
        step: clamp(cursor.step + (move.step ?? 0), 0, steps - 1),
      };
      const nextNote = noteAt(notes, next);
      setCursor({ ...next, byKey: true });
      // カーソルの下の音符が、そのまま選ばれる。選んだ音符と、消える音符が食い違わない
      onSelect(nextNote?.id ?? null);
      onSpeak(`${cellName(next)}${nextNote ? '、音符あり' : ''}`);
    } else if (event.key === 'Enter' || event.key === ' ') {
      activate(cursor, note, true);
      onSpeak(`${cellName(cursor)}${note ? 'の音符を選びました' : 'に音符を置きました'}`);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      setCursor({ ...cursor, byKey: true });
      if (note) onDelete(note);
      else onSpeak('消す音符がありません');
    } else {
      return;
    }
    event.preventDefault();
  };

  const handleFocus = () => {
    if (!grid.current?.matches(':focus-visible')) return;
    setCursor({ ...cursor, byKey: true });
    onSpeak(`${cellName(cursor)}${noteAt(notes, cursor) ? '、音符あり' : ''}`);
  };

  return (
    <div className="roll" ref={scroller}>
      <div className="roll-canvas" style={{ '--steps': steps } as CSSProperties}>
        <div className="roll-corner" />
        <div className="roll-ruler" aria-hidden="true">
          {Array.from({ length: bars }, (_, index) => (
            <span key={index}>{index + 1}</span>
          ))}
        </div>
        <div className="roll-labels" aria-hidden="true">
          {pitches.map((pitch) => (
            <span key={pitch} className={isOctaveStart(pitch) ? 'octave' : undefined}>
              {pitchName(pitch)}
            </span>
          ))}
        </div>
        <div
          ref={grid}
          className={`roll-grid${hovered && noteAt(notes, hovered) ? ' on-note' : ''}`}
          role="application"
          aria-label="ピアノロール"
          aria-describedby="roll-help"
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHovered(null)}
          onFocus={handleFocus}
        >
          {pitches.map((pitch) => (
            <div
              key={pitch}
              className={`roll-row${isBlackKey(pitch) ? ' black' : ''}${isOctaveStart(pitch) ? ' octave' : ''}`}
            />
          ))}
          <div className="roll-lines" />
          {hovered && (
            <div className="roll-hover" style={place(hovered.step, 1, rowOf(hovered.pitch))} />
          )}
          {notes.map((note) => (
            // 指やマウスは面で受け、座標だけで決める。ここの onClick は読み上げソフトのためにある
            <button
              key={note.id}
              type="button"
              tabIndex={-1}
              className="roll-note"
              aria-pressed={note.id === selectedId}
              aria-label={`${cellName(note)}、長さ ${note.length} マス`}
              style={place(note.step, note.length, rowOf(note.pitch))}
              onClick={(event) => {
                event.stopPropagation();
                activate(note, note, false);
              }}
            >
              {pitchName(note.pitch)}
            </button>
          ))}
          <div
            ref={cursorMark}
            className="roll-cursor"
            style={place(cursor.step, 1, rowOf(cursor.pitch))}
          />
          {playback && <div className="roll-playhead" ref={playhead} />}
        </div>
      </div>
    </div>
  );
}
