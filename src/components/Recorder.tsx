import { useEffect, useEffectEvent, useRef } from 'react';
import { MAX_RECORDING_SECONDS, type useRecorder } from '../hooks/useRecorder';
import { ActionButton } from './ActionButton';

/** 目盛りの左端にする大きさ。耳の感じ方に合わせて、デシベル（比の単位）で並べる */
const QUIETEST_DECIBELS = -60;

const meterRatio = (peak: number) =>
  Math.max(0, Math.min(1, 1 - (20 * Math.log10(Math.max(peak, 1e-6))) / QUIETEST_DECIBELS));

type Props = {
  recorder: ReturnType<typeof useRecorder>;
  onStart: () => void;
  onCancel: () => void;
};

/** 入力を選び、音の大きさを確かめてから録音する欄 */
export function Recorder({ recorder, onStart, onCancel }: Props) {
  const { phase, devices, deviceId, clipped } = recorder;
  const recording = phase === 'recording';
  const level = useRef<HTMLSpanElement>(null);
  const time = useRef<HTMLSpanElement>(null);

  const draw = useEffectEvent(() => {
    if (level.current) level.current.style.scale = `${meterRatio(recorder.readPeak())} 1`;
    if (time.current) time.current.textContent = recorder.elapsedSeconds().toFixed(1);
  });
  useEffect(() => {
    let frame = 0;
    const loop = () => {
      draw();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="recorder" role="group" aria-label="録音">
      {phase === 'opening' ? (
        <p role="status">
          マイクの準備をしています。ブラウザに聞かれたら、マイクの使用を許可してください。
        </p>
      ) : (
        <>
          {devices.length > 0 && (
            <label className="field">
              <span className="field-head">入力</span>
              <select
                value={deviceId}
                // 録音の途中で替えると、そこまでの音が無くなる
                disabled={recording}
                onChange={(event) => void recorder.open(event.target.value)}
              >
                {devices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `入力 ${index + 1}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="field" aria-hidden="true">
            <span className="field-head">入ってくる音の大きさ</span>
            <span className="level">
              <span ref={level} />
            </span>
          </div>
          <p className="level-warning" role="status">
            {clipped && '音が割れています。マイクを離すか、機器の音量を下げてください。'}
          </p>
          <div className="listen">
            <div className="time-display">
              <span aria-hidden="true">{recording ? '●' : '■'}</span>
              <span ref={time} aria-hidden="true" />
              <span aria-hidden="true">/</span>
              <span>
                <span className="visually-hidden">録音できる長さ </span>
                {MAX_RECORDING_SECONDS} 秒
              </span>
            </div>
            <ActionButton
              className="button primary"
              onClick={() => {
                if (recording) {
                  recorder.stop();
                  return;
                }
                onStart();
                recorder.start();
              }}
            >
              {recording ? '■ 録音を終える' : '● 録音を始める'}
            </ActionButton>
            {/* 録音中に出すと、「終える」と押し間違えたときに音が無くなる */}
            {!recording && <ActionButton onClick={onCancel}>やめる</ActionButton>}
          </div>
        </>
      )}
      {phase === 'opening' && <ActionButton onClick={onCancel}>やめる</ActionButton>}
    </div>
  );
}
