import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  inputErrorMessage,
  listAudioInputs,
  openAudioInput,
  startRecording,
  type AudioInput,
} from '../recorder';

/** 着信音には十分で、ブラウザのメモリにも収まる長さ */
export const MAX_RECORDING_SECONDS = 300;
/** これを超えたら、波形の頭がつぶれて音が割れている */
const CLIPPING_PEAK = 0.99;

type Recording = ReturnType<typeof startRecording> & { startedAt: number };
/** opening は、利用者の許可を待っている間も含む */
export type RecorderPhase = 'closed' | 'opening' | 'ready' | 'recording';

export function useRecorder(callbacks: {
  onRecorded: (file: File) => void;
  onError: (message: string, error?: unknown) => void;
}) {
  const [phase, setPhase] = useState<RecorderPhase>('closed');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [clipped, setClipped] = useState(false);
  const input = useRef<AudioInput | null>(null);
  const recording = useRef<Recording | null>(null);
  const latestOpen = useRef(0);

  const release = () => {
    // 許可を待っている間にやめたら、後から開いた入力も使わない
    latestOpen.current += 1;
    recording.current?.cancel();
    recording.current = null;
    input.current?.close();
    input.current = null;
  };
  const close = () => {
    release();
    setPhase('closed');
  };

  const handleUnplugged = useEffectEvent((lost: AudioInput) => {
    // 録音の途中なら、そこまでの音を受け取って終わる
    if (input.current !== lost || recording.current) return;
    close();
    callbacks.onError('使っていたマイクやライン入力が外れました。つなぎ直してください。');
  });

  const open = async (wanted?: string) => {
    release();
    const id = latestOpen.current;
    setPhase('opening');
    setClipped(false);
    try {
      const opened = await openAudioInput(wanted);
      if (id !== latestOpen.current) {
        opened.close();
        return;
      }
      input.current = opened;
      opened.stream.getAudioTracks()[0].onended = () => handleUnplugged(opened);
      setDeviceId(opened.deviceId);
      setPhase('ready');
      setDevices(await listAudioInputs());
    } catch (error) {
      if (id !== latestOpen.current) return;
      close();
      callbacks.onError(inputErrorMessage(error), error);
    }
  };

  const start = () => {
    if (!input.current) return;
    setClipped(false);
    try {
      const run = startRecording(input.current, (file) => {
        recording.current = null;
        close();
        callbacks.onRecorded(file);
      });
      recording.current = { ...run, startedAt: performance.now() };
      setPhase('recording');
    } catch (error) {
      close();
      callbacks.onError('このブラウザでは録音できませんでした。', error);
    }
  };
  const stop = () => recording.current?.stop();

  const elapsedSeconds = () =>
    recording.current ? (performance.now() - recording.current.startedAt) / 1000 : 0;

  // 画面を描く仕組みは、別のタブを見ている間は止まる。長さの上限は時計で守る
  const stopAtLimit = useEffectEvent(stop);
  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = window.setTimeout(() => stopAtLimit(), MAX_RECORDING_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase === 'closed') return;
    const refresh = () => void listAudioInputs().then(setDevices);
    navigator.mediaDevices.addEventListener('devicechange', refresh);
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh);
  }, [phase]);

  const releaseOnLeave = useEffectEvent(release);
  useEffect(() => () => releaseOnLeave(), []);

  return {
    phase,
    devices,
    deviceId,
    /** 録音の準備か録音の間に、音が割れたか */
    clipped,
    open,
    close,
    start,
    stop,
    elapsedSeconds,
    /** いまの音の大きさ。画面を描き直すたびに呼ぶ */
    readPeak: () => {
      const peak = input.current?.peak() ?? 0;
      if (peak >= CLIPPING_PEAK) setClipped(true);
      return peak;
    },
  };
}
