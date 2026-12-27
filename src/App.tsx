import { useMemo, useState } from 'react';
import { playSequence, renderWav, convertToInfobarWav } from './audio';
import { exportMidi, importMidi } from './midi';
import { decodeAudioFile, exportClipWav, previewClip } from './clip';
import { encodeM4R } from './m4r';
import type { Note, Project } from './types';

const PITCHES = Array.from({ length: 25 }, (_, i) => 84 - i);
const names = ['ド','ド♯','レ','レ♯','ミ','ファ','ファ♯','ソ','ソ♯','ラ','ラ♯','シ'];
const pitchName = (pitch: number) => `${names[pitch % 12]} ${Math.floor(pitch / 12) - 1}`;
function isValidProject(value: unknown): value is Project {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<Project>;
  if (typeof data.name !== 'string' || typeof data.bpm !== 'number' || !Number.isFinite(data.bpm) || data.bpm < 40 || data.bpm > 240) return false;
  if (typeof data.bars !== 'number' || ![1, 2, 4, 8].includes(data.bars) || !Array.isArray(data.notes)) return false;
  return data.notes.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const note = item as Partial<Note>;
    return typeof note.id === 'string' && typeof note.pitch === 'number' && Number.isInteger(note.pitch) && note.pitch >= 0 && note.pitch <= 127
      && typeof note.step === 'number' && Number.isInteger(note.step) && note.step >= 0 && note.step < data.bars! * 16
      && typeof note.length === 'number' && Number.isInteger(note.length) && note.length >= 1 && note.length <= 64
      && typeof note.velocity === 'number' && Number.isFinite(note.velocity) && note.velocity >= 0 && note.velocity <= 1;
  });
}

const initial: Project = { name: '新しい着メロ', bpm: 120, bars: 2, notes: [
  { id: 'n1', pitch: 72, step: 0, length: 2, velocity: 0.8 },
  { id: 'n2', pitch: 76, step: 2, length: 2, velocity: 0.8 },
  { id: 'n3', pitch: 79, step: 4, length: 2, velocity: 0.8 },
  { id: 'n4', pitch: 84, step: 6, length: 4, velocity: 0.8 },
  { id: 'n5', pitch: 79, step: 10, length: 2, velocity: 0.8 },
  { id: 'n6', pitch: 76, step: 12, length: 2, velocity: 0.8 },
] };

export default function App() {
  const [project, setProject] = useState<Project>(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [encodingM4R, setEncodingM4R] = useState(false);
  const [exportingInfobar, setExportingInfobar] = useState(false);
  const [clipBuffer, setClipBuffer] = useState<AudioBuffer | null>(null);
  const [clipName, setClipName] = useState('');
  const [clipStart, setClipStart] = useState(0);
  const [clipEnd, setClipEnd] = useState(0);
  const [fadeIn, setFadeIn] = useState(0.05);
  const [fadeOut, setFadeOut] = useState(0.15);
  const [clipGain, setClipGain] = useState(100);
  const [normalize, setNormalize] = useState(true);
  const steps = project.bars * 16;
  const sorted = useMemo(() => [...project.notes].sort((a,b) => a.step-b.step), [project.notes]);
  const update = (patch: Partial<Project>) => setProject(p => ({ ...p, ...patch }));
  const addNote = (pitch: number, step: number) => {
    const existing = project.notes.find(n => n.pitch === pitch && n.step === step);
    if (existing) { setSelected(existing.id); return; }
    const note = { id: crypto.randomUUID(), pitch, step, length: 2, velocity: 0.8 };
    setProject(p => ({ ...p, notes: [...p.notes, note] }));
    setSelected(note.id);
  };
  const selectedNote = project.notes.find(n => n.id === selected);
  const changeNote = (patch: Partial<Note>) => setProject(p => ({ ...p, notes: p.notes.map(n => n.id === selected ? { ...n, ...patch } : n) }));
  const play = async () => {
    if (!project.notes.length || playing) return;
    setPlaying(true);
    try { await playSequence(project.notes, project.bpm, project.bars); }
    finally { window.setTimeout(() => setPlaying(false), project.bars * 4 * 60 / project.bpm * 1000 + 300); }
  };
  const exportAudio = async () => {
    setExporting(true);
    try {
      const blob = await renderWav(project.notes, project.bpm, project.bars);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `${project.name || 'chakumelo'}.wav`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { alert('WAVの書き出しに失敗しました。ブラウザが音声レンダリングに対応しているか確認してください。'); }
    finally { setExporting(false); }
  };
  const saveBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const exportMelodyInfobar = async () => {
    setExportingInfobar(true);
    try {
      const wav = await renderWav(project.notes, project.bpm, project.bars);
      saveBlob(await convertToInfobarWav(wav), (project.name || 'chakumelo') + '-INFOBAR-ZERO.wav');
    } catch (error) {
      console.error(error);
      alert('INFOBAR ZERO用WAVの作成に失敗しました。別のブラウザで再試行してください。');
    } finally { setExportingInfobar(false); }
  };
  const exportClipInfobar = async () => {
    if (!clipBuffer) return;
    setExportingInfobar(true);
    try {
      const wav = exportClipWav(clipBuffer, clipStart, clipEnd, { fadeIn, fadeOut, gain: clipGain / 100, normalize });
      saveBlob(await convertToInfobarWav(wav), (clipName.replace(/\\.[^.]+$/, '') || 'ringtone') + '-INFOBAR-ZERO.wav');
    } catch (error) {
      console.error(error);
      alert('INFOBAR ZERO用WAVの作成に失敗しました。別のブラウザで再試行してください。');
    } finally { setExportingInfobar(false); }
  };
  const exportMelodyM4R = async () => {
    const duration = project.notes.reduce((max, n) => Math.max(max, (n.step + n.length) * 60 / project.bpm / 4), project.bars * 4 * 60 / project.bpm);
    if (duration > 40) { alert('iPhoneの着信音は40秒以内にしてください。小節数またはテンポを調整してください。'); return; }
    setEncodingM4R(true);
    try { const wav = await renderWav(project.notes, project.bpm, project.bars); saveBlob(await encodeM4R(wav), (project.name || 'chakumelo') + '.m4r'); }
    catch (error) { console.error(error); alert('M4R変換に失敗しました。インターネット接続を確認して再試行してください。'); }
    finally { setEncodingM4R(false); }
  };
  const exportClipM4R = async () => {
    if (!clipBuffer) return;
    if (clipEnd - clipStart > 40) { alert('iPhoneの着信音は40秒以内にしてください。終了位置を短くしてください。'); return; }
    setEncodingM4R(true);
    try { const wav = exportClipWav(clipBuffer, clipStart, clipEnd, { fadeIn, fadeOut, gain: clipGain / 100, normalize }); saveBlob(await encodeM4R(wav), (clipName.replace(/\\.[^.]+$/, '') || 'ringtone') + '.m4r'); }
    catch (error) { console.error(error); alert('M4R変換に失敗しました。インターネット接続を確認して再試行してください。'); }
    finally { setEncodingM4R(false); }
  };
  const loadAudio = async (file?: File) => { if (!file) return; try { const decoded = await decodeAudioFile(file); setClipBuffer(decoded); setClipName(file.name); setClipStart(0); setClipEnd(decoded.duration); } catch { alert('この音声ファイルを読み込めませんでした。対応形式を確認してください。'); } };
  const exportClip = () => { if (!clipBuffer) return; const blob = exportClipWav(clipBuffer, clipStart, clipEnd, { fadeIn, fadeOut, gain: clipGain / 100, normalize }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = (clipName.replace(/\\.[^.]+$/, '') || 'ringtone') + '-trimmed.wav'; a.click(); URL.revokeObjectURL(url); };
  const exportMidiFile = () => { const blob = exportMidi(project); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = (project.name || 'chakumelo') + '.mid'; a.click(); URL.revokeObjectURL(url); };
  const loadMidi = async (file?: File) => { if (!file) return; try { setProject(importMidi(await file.arrayBuffer(), file.name.replace(/\.mid(i)?$/i, '') || 'MIDI')); setSelected(null); } catch { alert('MIDIファイルを読み込めませんでした。'); } };
  const saveProject = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `${project.name || 'chakumelo'}.json`; a.click(); URL.revokeObjectURL(url);
  };
  const loadProject = async (file?: File) => {
    if (!file) return;
    try {
      const data: unknown = JSON.parse(await file.text());
      if (!isValidProject(data)) throw new Error('invalid');
      setProject(data); setSelected(null);
    } catch { alert('プロジェクトファイルを読み込めませんでした。'); }
  };

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark">♪</div><div><strong>ChakuMelo</strong><small>RINGTONE STUDIO</small></div></div>
      <div className="top-actions"><button className="button ghost" onClick={saveProject}>プロジェクト保存</button><label className="button ghost file-button">JSON読込<input type="file" accept=".json,application/json" onChange={e => void loadProject(e.target.files?.[0])}/></label><label className="button ghost file-button">MIDI読込<input type="file" accept=".mid,.midi,audio/midi" onChange={e => void loadMidi(e.target.files?.[0])}/></label><button className="button ghost" onClick={exportMidiFile}>MIDI書出</button><button className="button ghost" onClick={() => void exportAudio()} disabled={exporting}>{exporting ? '書き出し中…' : 'Android用WAV'}</button><button className="button ghost" onClick={() => void exportMelodyInfobar()} disabled={exportingInfobar}>{exportingInfobar ? '変換中…' : 'INFOBAR ZERO用WAV'}</button><button className="button primary" onClick={() => void exportMelodyM4R()} disabled={encodingM4R}>{encodingM4R ? 'M4R変換中…' : 'iPhone用M4R ↓'}</button></div>
    </header>
    <section className="hero"><div><div className="eyebrow">MELODY EDITOR</div><h1>自分だけの着メロを、<span>作ろう。</span></h1><p>音を並べて、聴いて、着信音に。まずは自由にメロディを組み立てましょう。</p></div><div className="hero-note">♫</div></section>
    <section className="editor-card clip-panel">
      <div className="section-heading"><div><div className="eyebrow">AUDIO RINGTONE MAKER</div><h2>音声ファイルから着メロを作る</h2></div><label className="button ghost file-button">音声ファイルを選択<input type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" onChange={e => void loadAudio(e.target.files?.[0])}/></label></div>
      {clipBuffer ? <><div className="clip-meta"><strong>{clipName}</strong><span>{clipBuffer.duration.toFixed(2)} 秒 · {clipBuffer.numberOfChannels} ch · {clipBuffer.sampleRate} Hz</span></div>
        <div className="clip-range"><label>開始 <b>{clipStart.toFixed(2)}s</b></label><input type="range" min="0" max={Math.max(0.1,clipBuffer.duration)} step="0.01" value={clipStart} onChange={e=>setClipStart(Math.min(Number(e.target.value),clipEnd-0.05))}/></div>
        <div className="clip-range"><label>終了 <b>{clipEnd.toFixed(2)}s</b></label><input type="range" min="0.1" max={Math.max(0.1,clipBuffer.duration)} step="0.01" value={clipEnd} onChange={e=>setClipEnd(Math.max(Number(e.target.value),clipStart+0.05))}/></div>
        <div className="clip-options"><label>フェードイン <b>{fadeIn.toFixed(2)}s</b><input type="range" min="0" max={Math.min(2,Math.max(0.05,clipEnd-clipStart))} step="0.05" value={fadeIn} onChange={e=>setFadeIn(Number(e.target.value))}/></label><label>フェードアウト <b>{fadeOut.toFixed(2)}s</b><input type="range" min="0" max={Math.min(2,Math.max(0.05,clipEnd-clipStart))} step="0.05" value={fadeOut} onChange={e=>setFadeOut(Number(e.target.value))}/></label><label>音量 <b>{clipGain}%</b><input type="range" min="0" max="200" step="5" value={clipGain} onChange={e=>setClipGain(Number(e.target.value))}/></label><label className="check-option"><input type="checkbox" checked={normalize} onChange={e=>setNormalize(e.target.checked)}/> 音量を自動正規化</label></div><div className="clip-actions"><button className="button ghost" onClick={()=>void previewClip(clipBuffer,clipStart,clipEnd)}>▶ 選択範囲を試聴</button><button className="button ghost" onClick={exportClip}>Android用WAV保存</button><button className="button ghost" onClick={() => void exportClipInfobar()} disabled={exportingInfobar}>{exportingInfobar ? '変換中…' : 'INFOBAR ZERO用WAV保存'}</button><button className="button primary" onClick={()=>void exportClipM4R()} disabled={encodingM4R}>{encodingM4R ? "M4R変換中…" : "iPhone用M4R保存"}</button><span>選択範囲 {Math.max(0,clipEnd-clipStart).toFixed(2)} 秒</span></div>
      </> : <p className="muted">MP3・WAV・M4Aなどの音声を読み込み、開始・終了位置を指定して必要な部分だけ書き出せます。INFOBAR ZERO向けは44.1kHz・16bit・ステレオPCM WAVに変換します。</p>}
    </section>
    <section className="control-panel">
      <div className="project-name"><label>PROJECT NAME</label><input value={project.name} onChange={e => update({name:e.target.value})}/></div>
      <div className="control"><label>TEMPO</label><div className="stepper"><button onClick={() => update({bpm:Math.max(40,project.bpm-5)})}>−</button><b>{project.bpm}</b><span>BPM</span><button onClick={() => update({bpm:Math.min(240,project.bpm+5)})}>＋</button></div></div>
      <div className="control"><label>LENGTH</label><select value={project.bars} onChange={e => update({bars:Number(e.target.value)})}><option value={1}>1 小節</option><option value={2}>2 小節</option><option value={4}>4 小節</option><option value={8}>8 小節</option></select></div>
      <button className="play-button" onClick={() => void play()} disabled={playing || !project.notes.length}>{playing ? '再生中…' : '▶  試聴する'}</button>
    </section>
    <section className="editor-card">
      <div className="section-heading"><div><div className="eyebrow">PIANO ROLL</div><h2>メロディエディター</h2></div><div className="hint">マス目をクリックして音符を追加</div></div>
      <div className="piano-wrap"><div className="pitch-labels">{PITCHES.map(p => <div key={p} className={p%12===0?'c-key':''}>{pitchName(p)}</div>)}</div><div className="grid-scroll"><div className="piano-grid" style={{gridTemplateColumns:`repeat(${steps}, minmax(28px, 1fr))`}}>{PITCHES.map(p => <div className="pitch-row" key={p}>{Array.from({length:steps},(_,s) => <button key={s} aria-label={`${pitchName(p)} step ${s+1}`} className={`cell ${s%4===0?'beat':''} ${s%16===0?'bar-start':''}`} onClick={() => addNote(p,s)} />)}</div>)}{sorted.map(n => <button key={n.id} title={`${pitchName(n.pitch)} / ${n.length} steps`} className={`note-block ${selected===n.id?'selected':''}`} style={{left:`calc(${n.step} * (100% / ${steps}))`,top:`calc(${(84-n.pitch)} * 28px)`,width:`calc(${n.length} * (100% / ${steps}) - 3px)`}} onClick={() => setSelected(n.id)}>{pitchName(n.pitch)}</button>)}</div></div></div>
      <div className="editor-footer"><span>低音 ↑ 高音</span><span>{project.notes.length} NOTES　·　{project.bars} BARS</span></div>
    </section>
    <section className="bottom-grid">
      <div className="editor-card note-inspector"><div className="eyebrow">NOTE SETTINGS</div><h2>音符の設定</h2>{selectedNote ? <><div className="inspector-row"><label>音程</label><strong>{pitchName(selectedNote.pitch)}</strong></div><div className="inspector-row"><label>音程</label><div className="range-wrap"><input type="range" min="60" max="84" value={selectedNote.pitch} onChange={e=>changeNote({pitch:Number(e.target.value)})}/><b>{pitchName(selectedNote.pitch)}</b></div></div><div className="inspector-row"><label>位置</label><div className="range-wrap"><input type="range" min="0" max={Math.max(0,steps-1)} value={selectedNote.step} onChange={e=>changeNote({step:Number(e.target.value)})}/><b>{selectedNote.step+1} / {steps}</b></div></div><div className="inspector-row"><label>長さ</label><div className="range-wrap"><input type="range" min="1" max="16" value={selectedNote.length} onChange={e => changeNote({length:Number(e.target.value)})}/><b>{selectedNote.length} step</b></div></div><div className="inspector-row"><label>ベロシティ</label><div className="range-wrap"><input type="range" min="0.1" max="1" step="0.05" value={selectedNote.velocity} onChange={e => changeNote({velocity:Number(e.target.value)})}/><b>{Math.round(selectedNote.velocity*100)}%</b></div></div><button className="button ghost" onClick={() => {const copy={...selectedNote,id:crypto.randomUUID(),step:Math.min(steps-1,selectedNote.step+selectedNote.length)};setProject(p=>({...p,notes:[...p.notes,copy]}));setSelected(copy.id)}}>音符を複製</button> <button className="button danger" onClick={() => {setProject(p=>({...p,notes:p.notes.filter(n=>n.id!==selected)}));setSelected(null)}}>選択した音符を削除</button></> : <p className="muted">ピアノロールの音符を選択すると、長さや強さを編集できます。</p>}</div>
      <div className="editor-card tips"><div className="eyebrow">HOW TO USE</div><h2>かんたん3ステップ</h2><ol><li><b>音符を追加</b><span>グリッド上の好きな位置をクリック。</span></li><li><b>メロディを調整</b><span>音符を選んで長さ・強さを変更。</span></li><li><b>試聴・書き出し</b><span>再生して確認し、WAV形式で保存。</span></li></ol></div>
    </section>
    <footer>ChakuMelo <span>·</span> Create your own ringtone.</footer>
  </main>;
}