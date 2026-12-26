export async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const context = new AudioContext();
  try { return await context.decodeAudioData(await file.arrayBuffer()); }
  finally { await context.close(); }
}
export async function previewClip(buffer: AudioBuffer, start: number, end: number): Promise<void> {
  const context = new AudioContext();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start(0, start, Math.max(0.02, end - start));
  window.setTimeout(() => void context.close(), (end - start) * 1000 + 250);
}
export function exportClipWav(buffer: AudioBuffer, start: number, end: number): Blob {
  const rate = buffer.sampleRate;
  const first = Math.max(0, Math.floor(start * rate));
  const last = Math.min(buffer.length, Math.max(first + 1, Math.floor(end * rate)));
  const frames = last - first, channels = Math.min(2, buffer.numberOfChannels);
  const bytes = new ArrayBuffer(44 + frames * channels * 2);
  const view = new DataView(bytes);
  const write = (offset:number, value:string) => [...value].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
  write(0,'RIFF'); view.setUint32(4,36+frames*channels*2,true); write(8,'WAVE');
  write(12,'fmt '); view.setUint32(16,16,true); view.setUint16(20,1,true);
  view.setUint16(22,channels,true); view.setUint32(24,rate,true);
  view.setUint32(28,rate*channels*2,true); view.setUint16(32,channels*2,true); view.setUint16(34,16,true);
  write(36,'data'); view.setUint32(40,frames*channels*2,true);
  const data=Array.from({length:channels},(_,ch)=>buffer.getChannelData(ch));
  let offset=44;
  for(let i=first;i<last;i++) for(let ch=0;ch<channels;ch++){
    const sample=Math.max(-1,Math.min(1,data[ch][i]));
    view.setInt16(offset,sample<0?sample*32768:sample*32767,true);offset+=2;
  }
  return new Blob([bytes],{type:'audio/wav'});
}
