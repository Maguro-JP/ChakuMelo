import { SAMPLES } from '../samples';
import type { Project } from '../types';
import { MiniRoll } from './MiniRoll';

export function SampleLibrary({ onOpen }: { onOpen: (project: Project) => void }) {
  return (
    <section className="panel" aria-labelledby="samples-heading">
      <div className="panel-heading">
        <h2 id="samples-heading">サンプルから始める</h2>
        <p>読み込んだ後は、音符も音色も自由に変えられます。</p>
      </div>
      <ul className="samples">
        {SAMPLES.map(({ description, project }) => (
          <li key={project.name}>
            <MiniRoll project={project} />
            <div className="sample-text">
              <h3>{project.name}</h3>
              <p>
                {description}・テンポ {project.bpm}
              </p>
            </div>
            <button
              type="button"
              className="button"
              aria-label={`${project.name} を使う`}
              onClick={() => onOpen(project)}
            >
              使う
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
