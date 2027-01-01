import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { renderProject } from './audio';
import { ActionButton } from './components/ActionButton';
import { ClipMaker } from './components/ClipMaker';
import { ExportButtons, IPHONE_MAX_SECONDS } from './components/ExportButtons';
import { FileButton } from './components/FileButton';
import { Guide } from './components/Guide';
import { HistoryButtons } from './components/HistoryButtons';
import { NoteInspector } from './components/NoteInspector';
import { NoticeBar } from './components/NoticeBar';
import { PianoRoll } from './components/PianoRoll';
import { ProjectControls } from './components/ProjectControls';
import { SampleLibrary } from './components/SampleLibrary';
import { saveBlob, toFileName } from './download';
import { useExporter, type ExportJob } from './hooks/useExporter';
import { redoneMessage, undoneMessage } from './hooks/useHistory';
import { useNotice } from './hooks/useNotice';
import { usePlayer } from './hooks/usePlayer';
import { useProject, type DraftStatus } from './hooks/useProject';
import { exportMidi } from './midi';
import {
  audibleNotes,
  cellName,
  createEmptyProject,
  createNoteId,
  freeStepsAt,
  projectSeconds,
  secondsPerStep,
  serializeProject,
  totalSteps,
  visibleNotes,
  waveformNear,
  type Cell,
} from './project';
import { quoted } from './quoted';
import { readSong, SongFileError } from './songFile';
import type { Note, Project } from './types';
import { undoKeyOf } from './undoKey';

const NEW_NOTE_LENGTH = 2;
const NEW_NOTE_VELOCITY = 0.8;

const DRAFT_MESSAGES: Record<DraftStatus, string> = {
  saved:
    '編集中の曲は、このブラウザに自動で残ります。ほかの端末へ移すときは「保存」を使ってください。',
  elsewhere:
    '別のタブでも編集しています。タブを閉じた後に残るのは、最後に編集した曲だけです。両方残すには「保存」を使ってください。',
  unavailable: 'このブラウザでは自動で残せません。閉じる前に「保存」を押してください。',
};

export default function App() {
  const { project, songKey, draftStatus, ...history } = useProject();
  const { canUndo, canRedo } = history;
  const notices = useNotice();
  const { notice, notify, reportError, dismiss, spoken, speak } = notices;
  const [selection, setSelection] = useState<{ id: string; reveal: boolean } | null>(null);
  const [stepsPerSecond, setStepsPerSecond] = useState(0);
  const editor = useRef<HTMLElement>(null);
  const inspector = useRef<HTMLDivElement>(null);
  const rollGrid = useRef<HTMLDivElement>(null);

  const clearError = () => {
    if (notice?.tone === 'error') dismiss();
  };
  const saveFile = (file: Blob, filename: string, hint = '') => {
    saveBlob(file, filename);
    notify({ tone: 'info', text: `${quoted(filename)}を保存しました。${hint}` });
  };
  const player = usePlayer((error) =>
    reportError('音を鳴らせませんでした。もう一度押してみてください。', error),
  );
  const exporter = useExporter({
    onReady: (file, filename, format) =>
      saveFile(
        file,
        filename,
        // WAV は編集に使う形式で、着信音の説明には出てこない
        format === 'wav' ? '' : '設定のしかたは、下の「着信音に設定する」にあります。',
      ),
    onError: (error, format) =>
      reportError(
        format === 'wav'
          ? '書き出せませんでした。もう一度お試しください。'
          : '変換できませんでした。通信環境を確かめて、もう一度お試しください。',
        error,
      ),
  });
  const runExport = (job: ExportJob) => {
    clearError();
    void exporter.run(job);
  };

  const notes = useMemo(() => visibleNotes(project), [project]);
  const silentNotes = useMemo(() => notes.length - audibleNotes(project).length, [notes, project]);
  const hiddenNotes = project.notes.length - notes.length;
  const selectedNote = notes.find((note) => note.id === selection?.id) ?? null;
  const steps = totalSteps(project);
  const fileName = toFileName(project.name, 'chakumelo');

  // ---- 編集 ----

  const edit = (change: (project: Project) => Project, mergeKey?: string) => {
    // お知らせの「元に戻す」は直前の操作だけが対象で、失敗の知らせも過ぎた話になる
    if (notice) dismiss();
    history.edit(change, mergeKey);
  };
  const changeProject = (patch: Partial<Project>, key: string) =>
    edit((current) => ({ ...current, ...patch }), key);
  const insertNote = (note: Note) => {
    edit((current) => ({ ...current, notes: [...current.notes, note] }));
    setSelection({ id: note.id, reveal: false });
  };

  const addNote = (cell: Cell) =>
    insertNote({
      id: createNoteId(),
      ...cell,
      length: Math.min(NEW_NOTE_LENGTH, freeStepsAt(notes, cell, steps)),
      velocity: NEW_NOTE_VELOCITY,
      waveform: waveformNear(notes, cell),
    });
  const changeNote = (id: string, patch: Partial<Note>, key: string) =>
    edit(
      (current) => ({
        ...current,
        notes: current.notes.map((note) => (note.id === id ? { ...note, ...patch } : note)),
      }),
      `${id}:${key}`,
    );
  const deleteNote = (target: Note) => {
    edit((current) => ({
      ...current,
      notes: current.notes.filter((note) => note.id !== target.id),
    }));
    setSelection(null);
    // 設定欄の「削除」は押すと無くなる。行き場を失わないように、フォーカスをロールへ戻す
    rollGrid.current?.focus({ preventScroll: true });
    speak(`${cellName(target)}の音符を消しました`);
  };
  /** 複製を置く場所と、そこに空いているマスの数 */
  const cellAfter = (note: Note): Cell => ({ pitch: note.pitch, step: note.step + note.length });
  const roomAfter = (note: Note) => freeStepsAt(notes, cellAfter(note), steps);
  const duplicateNote = (note: Note) => {
    const length = Math.min(note.length, roomAfter(note));
    const copy = { ...note, ...cellAfter(note), id: createNoteId(), length };
    insertNote(copy);
    speak(`${cellName(copy)}に複製しました`);
  };

  const tellSongSwapped = () =>
    notify({
      tone: 'info',
      text: '前の曲に戻しました。今までの曲には「やり直す」で戻れます。',
    });
  const undo = () => {
    dismiss();
    history.undo();
    if (history.undoSwapsSong) tellSongSwapped();
    else speak(undoneMessage(canUndo));
  };
  const redo = () => {
    dismiss();
    history.redo();
    speak(redoneMessage(canRedo));
  };

  const handleShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    // 音声の切り出しの欄は、自分の履歴を戻し終えている
    if (event.defaultPrevented) return;
    const key = undoKeyOf(event);
    if (!key) return;
    event.preventDefault();
    if (key === 'undo') undo();
    else redo();
  });
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => handleShortcut(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const selectNote = (id: string | null, reveal = false) => {
    setSelection(id === null ? null : { id, reveal });
    // 広い画面では、下に出るお知らせが設定欄に重なる
    if (reveal && notice) dismiss();
  };
  // 音符を名指しで選んだら、設定欄を見える所まで送る。音符を続けて置いている間は動かさない
  useEffect(() => {
    if (selection?.reveal) inspector.current?.scrollIntoView({ block: 'nearest' });
  }, [selection]);

  // ---- 開く・保存する ----

  const backToPreviousSong = () => {
    history.undo();
    tellSongSwapped();
    // 押したボタンはお知らせごと消える
    editor.current?.focus({ preventScroll: true });
  };
  /** 編集中の曲を差し替える。直前の曲は「元に戻す」で取り戻せる */
  const openProject = (next: Project, message: string) => {
    history.open(next);
    // 押したボタンは画面の外へ出るので、フォーカスも編集欄へ移す
    editor.current?.focus({ preventScroll: true });
    editor.current?.scrollIntoView({ block: 'start' });
    notify({ tone: 'info', text: message, onUndo: backToPreviousSong });
  };
  // 「元に戻す」で前の曲に戻ったときも、替わる前の曲を鳴らし続けない
  const leaveSong = useEffectEvent(() => {
    player.stop('melody');
    setSelection(null);
  });
  useEffect(() => leaveSong(), [songKey]);

  const openFile = async (file: File) => {
    try {
      const { project: next, message } = readSong(await file.arrayBuffer(), file.name);
      openProject(next, message);
    } catch (error) {
      const reason = error instanceof SongFileError ? error.message : 'もう一度お試しください。';
      reportError(`このファイルは開けませんでした。${reason}`, error);
    }
  };

  const saveProject = () =>
    saveFile(
      new Blob([serializeProject(project)], { type: 'application/json' }),
      `${fileName}.json`,
      '「開く」で選ぶと続きから作れます。着信音にするには「書き出す」を使ってください。',
    );

  // ---- 試聴 ----

  const melody = player.of('melody');
  const toggleMelody = () => {
    if (melody.active) {
      player.stop();
      return;
    }
    clearError();
    setStepsPerSecond(1 / secondsPerStep(project.bpm));
    void player.play('melody', () => renderProject(project));
  };

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="36" height="36" />
          <span>ChakuMelo</span>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="button"
            onClick={() => openProject(createEmptyProject(), '新しい曲を始めました。')}
          >
            新規
          </button>
          <FileButton accept=".json,application/json,.mid,.midi,audio/midi" onSelect={openFile}>
            開く
          </FileButton>
          <button type="button" className="button" onClick={saveProject}>
            保存
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <h1>
            自分だけの着メロを、<em>作ろう。</em>
          </h1>
          <p>音を並べて、聴いて、着信音に。インストールも登録もいりません。</p>
        </section>

        <SampleLibrary
          onOpen={(sample) => openProject(sample, `${quoted(sample.name)}を読み込みました。`)}
        />

        <section className="panel" ref={editor} tabIndex={-1} aria-labelledby="editor-heading">
          <div className="panel-heading">
            <h2 id="editor-heading">メロディを作る</h2>
            <p id="roll-help">
              空いたマスを押すと音符が入り、音符を押すと下の欄で変更や削除ができます。
              <span className="keyboard-help">
                キーボードでは、矢印でカーソルを動かし、Enter で音符を置き、Delete で消します。
              </span>
            </p>
            <HistoryButtons
              label="メロディの取り消し"
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={undo}
              onRedo={redo}
            />
          </div>

          <ProjectControls
            project={project}
            listening={melody}
            canPlay={notes.length > 0}
            onChange={changeProject}
            onTogglePlay={toggleMelody}
            onUnreadable={(text) => notify({ tone: 'info', text })}
            onSpeak={speak}
          />

          <PianoRoll
            notes={notes}
            bars={project.bars}
            selectedId={selectedNote?.id ?? null}
            playback={melody.playback}
            stepsPerSecond={stepsPerSecond}
            songKey={songKey}
            grid={rollGrid}
            onSelect={selectNote}
            onAdd={addNote}
            onDelete={deleteNote}
            onSpeak={speak}
          />
          <p className="roll-summary">
            {notes.length} 音
            {silentNotes > 0 && `（うち ${silentNotes} 音は、同じ高さの音符に重なって鳴りません）`}
            {hiddenNotes > 0 &&
              `（ほかに ${hiddenNotes} 音が小節の外にあります。小節を増やすと戻ります）`}
          </p>

          <div className="inspector-area" ref={inspector}>
            {selectedNote ? (
              <NoteInspector
                note={selectedNote}
                steps={steps}
                canDuplicate={roomAfter(selectedNote) > 0}
                onChange={(patch, key) => changeNote(selectedNote.id, patch, key)}
                onDuplicate={() => duplicateNote(selectedNote)}
                onDelete={() => deleteNote(selectedNote)}
                onSpeak={speak}
              />
            ) : (
              <p className="inspector empty">
                音符を押すと、ここで音程・位置・長さ・音色を変えられます。
              </p>
            )}
          </div>

          <ExportButtons
            source="melody"
            seconds={projectSeconds(project)}
            shortenHint="小節を減らすか、テンポを上げてください。途中だけを使うなら、WAV に書き出してから、下の「録音や音声ファイルから作る」で切り出せます。"
            progress={exporter.progress}
            disabled={notes.length === 0}
            onExport={(format) =>
              runExport({
                source: 'melody',
                format,
                name: fileName,
                render: () =>
                  renderProject(project, format === 'm4r' ? IPHONE_MAX_SECONDS : undefined),
              })
            }
          >
            <ActionButton
              blocked={notes.length === 0}
              onClick={() => saveFile(exportMidi(project), `${fileName}.mid`)}
            >
              MIDI
            </ActionButton>
          </ExportButtons>
          <p className="draft-status">{DRAFT_MESSAGES[draftStatus]}</p>
        </section>

        <ClipMaker
          notices={notices}
          listening={player.of('clip')}
          progress={exporter.progress}
          onPlay={(render) => {
            clearError();
            void player.play('clip', render);
          }}
          onStop={() => player.stop('clip')}
          onSilence={() => player.stop()}
          onSaveFile={saveFile}
          onExport={runExport}
        />

        <Guide />
      </main>

      <footer>ChakuMelo</footer>

      <NoticeBar notice={notice} spoken={spoken} onDismiss={dismiss} />
    </>
  );
}
