import type { Project } from '../types';
import { totalSteps } from '../project';

/** 曲の形を小さく描く。飾りなので読み上げからは外す */
export function MiniRoll({ project }: { project: Project }) {
  const pitches = project.notes.map((note) => note.pitch);
  const high = Math.max(...pitches) + 1;
  const low = Math.min(...pitches) - 1;
  return (
    <svg
      className="mini-roll"
      viewBox={`0 0 ${totalSteps(project)} ${high - low + 1}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {project.notes.map((note) => (
        <rect
          key={note.id}
          x={note.step + 0.1}
          y={high - note.pitch}
          width={note.length - 0.2}
          height={1}
        />
      ))}
    </svg>
  );
}
