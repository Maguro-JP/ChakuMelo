import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import type { PitchRange } from '../pitch';
import type { Playback } from '../playback';
import { STEPS_PER_BAR } from '../project';
import type { Note } from '../types';
import { usePlaybackFrame } from './usePlayer';

const STEPS_PER_BEAT = 4;
/** 音符が1つも無い曲で、最初に見せる高さ */
export const HOME_PITCH = 72;

type Options = {
  grid: RefObject<HTMLDivElement | null>;
  notes: Note[];
  selected: Note | undefined;
  range: PitchRange;
  steps: number;
  /** 曲を差し替えるたびに変わる値 */
  songKey: number;
  playback: Playback | null;
  stepsPerSecond: number;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** 最初に鳴る音符。同時に鳴る中では、旋律であることの多いいちばん高い音 */
const firstNoteOf = (notes: Note[]): Note | undefined =>
  [...notes].sort((a, b) => a.step - b.step || b.pitch - a.pitch)[0];

/** ピアノロールの枠を、見せたいところまで送る。動かすのは枠の中だけで、ページは動かさない */
export function useRollScroll({
  grid,
  notes,
  selected,
  range,
  steps,
  songKey,
  playback,
  stepsPerSecond,
}: Options) {
  const scroller = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);

  /** 音名の列と小節番号の行は固定されているので、見える範囲から除く */
  const measure = () => {
    const view = scroller.current!;
    const area = grid.current!;
    return {
      view,
      cellWidth: area.clientWidth / steps,
      rowHeight: area.clientHeight / (range.high - range.low + 1),
      viewWidth: view.clientWidth - area.offsetLeft,
      viewHeight: view.clientHeight - area.offsetTop,
    };
  };

  // 曲を差し替えたら、最初の音を必ず見せ、なるべく多くの音が入る高さに合わせる
  const showSong = useEffectEvent(() => {
    const { view, cellWidth, rowHeight, viewWidth, viewHeight } = measure();
    const first = firstNoteOf(notes) ?? { pitch: HOME_PITCH, step: 0 };
    const viewSteps = viewWidth / cellWidth;
    // 前奏が空いている曲は、最初の音のある小節まで送る。それでも入らなければ、その音まで送る
    const barStart = first.step - (first.step % STEPS_PER_BAR);
    const showsFirst = (from: number) => first.step + STEPS_PER_BEAT <= from + viewSteps;
    const fromStep = [0, barStart].find(showsFirst) ?? first.step;
    const pitches = notes
      .filter((note) => note.step + note.length > fromStep && note.step < fromStep + viewSteps)
      .map((note) => note.pitch)
      .concat(first.pitch);
    const middle = (Math.max(...pitches) + Math.min(...pitches)) / 2;
    const rows = Math.floor(viewHeight / rowHeight);
    const topPitch = clamp(
      Math.ceil(middle + (rows - 1) / 2),
      first.pitch,
      first.pitch + Math.max(0, rows - 1),
    );
    view.scrollTop = (range.high - topPitch) * rowHeight;
    view.scrollLeft = fromStep * cellWidth;
  });
  useEffect(() => {
    showSong();
  }, [songKey]);

  // つまみで動かした音符や、複製した音符が枠の外へ出たら追いかける
  const showSelected = useEffectEvent(() => {
    if (!selected) return;
    const { view, cellWidth, rowHeight, viewWidth, viewHeight } = measure();
    const top = (range.high - selected.pitch) * rowHeight;
    view.scrollTop = clamp(view.scrollTop, top + rowHeight - viewHeight, top);
    const left = selected.step * cellWidth;
    const right = left + selected.length * cellWidth;
    const hidden = right <= view.scrollLeft || left >= view.scrollLeft + viewWidth;
    if (hidden) view.scrollLeft = left;
  });
  useEffect(() => {
    showSelected();
  }, [selected?.id, selected?.pitch, selected?.step]);

  // 再生中は、線が右端を越えるたびに送る。手で別の場所を見ている間は動かさない
  const following = useRef(true);
  const lastLeft = useRef(0);
  useEffect(() => {
    if (!playback) return;
    following.current = true;
    scroller.current?.scrollTo({ left: 0 });
    lastLeft.current = 0;
  }, [playback]);
  usePlaybackFrame(playback, (elapsedSeconds) => {
    const { view, cellWidth, viewWidth } = measure();
    const x = Math.min(steps, elapsedSeconds * stepsPerSecond) * cellWidth;
    if (playhead.current) playhead.current.style.transform = `translateX(${x}px)`;
    const rightEdge = view.scrollLeft + viewWidth;
    const inView = x >= view.scrollLeft && x <= rightEdge;
    // 前のコマから位置が変わっていたら、利用者が手で送っている
    if (inView || view.scrollLeft !== lastLeft.current) following.current = inView;
    if (following.current && !inView) view.scrollLeft = x;
    lastLeft.current = view.scrollLeft;
  });

  return { scroller, playhead };
}
