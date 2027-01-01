import retroPulse from '../samples/retro-pulse.json';
import softBell from '../samples/soft-bell.json';
import sparkPop from '../samples/spark-pop.json';
import { parseProject } from './project';
import type { Project } from './types';

export type Sample = { description: string; project: Project };

/** ビルドに直接含める。通信で取りに行くと、置き忘れたときに実行するまで気付けない */
export const SAMPLES: readonly Sample[] = [
  { description: '明るく弾むポップ', project: parseProject(sparkPop) },
  { description: 'レトロゲーム風の電子音', project: parseProject(retroPulse) },
  { description: 'やわらかく穏やかな通知音', project: parseProject(softBell) },
];
