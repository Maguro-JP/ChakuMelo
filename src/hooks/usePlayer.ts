import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { startPlayback, type Playback } from '../playback';
import type { Samples } from '../types';

export type PlayerSource = 'melody' | 'clip';

type PlayerState = { source: PlayerSource; playback: Playback | null };
/** 押してから鳴り始めるまでの間は、active なのに playback がまだ無い */
export type Listening = { active: boolean; playback: Playback | null };

/** 試聴は同時に1つだけ。別の試聴を始めると、前のものは止まる */
export function usePlayer(onError: (error: unknown) => void) {
  const [state, setState] = useState<PlayerState | null>(null);
  const current = useRef<(PlayerState & { stopped: boolean }) | null>(null);

  /** only を渡すと、それを鳴らしているときだけ止める */
  const stop = (only?: PlayerSource) => {
    const run = current.current;
    if (!run || (only && run.source !== only)) return;
    run.stopped = true;
    run.playback?.stop();
    current.current = null;
    setState(null);
  };

  const play = async (source: PlayerSource, render: () => Samples | Promise<Samples>) => {
    stop();
    const run: PlayerState & { stopped: boolean } = { source, playback: null, stopped: false };
    current.current = run;
    setState({ source, playback: null });
    const finish = () => {
      if (current.current !== run) return;
      current.current = null;
      setState(null);
    };
    try {
      const playback = await startPlayback(render, finish);
      // 波形を作っている間に止められていたら、鳴らさずに終える
      if (run.stopped) {
        playback.stop();
        return;
      }
      run.playback = playback;
      setState({ source, playback });
    } catch (error) {
      if (run.stopped) return;
      finish();
      onError(error);
    }
  };

  useEffect(
    () => () => {
      current.current?.playback?.stop();
      if (current.current) current.current.stopped = true;
    },
    [],
  );

  /** source の試聴の様子。active は、波形を作っている間から true になる */
  const of = (source: PlayerSource): Listening =>
    state?.source === source
      ? { active: true, playback: state.playback }
      : { active: false, playback: null };

  return { of, play, stop };
}

/** 再生中、画面を描き直すたびに経過秒数を渡す */
export function usePlaybackFrame(
  playback: Playback | null,
  draw: (elapsedSeconds: number) => void,
): void {
  const onFrame = useEffectEvent(draw);
  useEffect(() => {
    if (!playback) return;
    let frame = 0;
    const loop = () => {
      onFrame(playback.elapsedSeconds());
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playback]);
}
