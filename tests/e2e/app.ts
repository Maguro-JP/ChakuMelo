import { test as base, expect } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Project } from '../../src/types';

export { expect };

export const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

export const test = base.extend<{ noHiddenFailures: void }>({
  /** どの試験でも、画面の例外と、配信されていないファイルを見逃さない */
  noHiddenFailures: [
    async ({ page }, use) => {
      const failures: string[] = [];
      page.on('pageerror', (error) => failures.push(error.message));
      page.on('response', (response) => {
        if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
      });
      // 書体が後から届くと配置が動き、押す場所がずれることがある
      await page.route(FONTS, (route) => route.abort());
      await page.goto('/');
      await use();
      expect(failures).toEqual([]);
    },
    { auto: true },
  ],
});

/** 新しいタブで開く。タブを閉じてから開き直したときと、同じ状態から始まる */
export async function openTab(context: BrowserContext): Promise<Page> {
  const tab = await context.newPage();
  await tab.route(FONTS, (route) => route.abort());
  await tab.goto('/');
  return tab;
}

/** お知らせに付いている「元に戻す」 */
export const undoFromNotice = (page: Page) =>
  page.locator('.notice').getByRole('button', { name: '元に戻す' });

export const notesOf = (page: Page) => page.locator('.roll-note');
export const selectedNote = (page: Page) => page.locator('.roll-note[aria-pressed="true"]');
export const rollOf = (page: Page) => page.getByRole('application', { name: 'ピアノロール' });

/** 音符の見えている場所を押す。押されたことは下の面が受け取るので、Playwright の確認は省く */
export const pressNote = (note: Locator) => note.click({ force: true });

export const jsonFile = (project: Project) => ({
  name: `${project.name}.json`,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(project)),
});

/** 押して保存されたファイルの、名前と中身 */
export async function saved(
  page: Page,
  buttonName: string | RegExp,
  within = page.locator('body'),
) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    within.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  return { name: download.suggestedFilename(), data: await readFile(await download.path()) };
}

/** 波形の中身を、秒で指定して調べる */
export function inspectWave(samples: Float32Array, sampleRate: number) {
  const between = (from: number, to: number) =>
    samples.subarray(Math.floor(from * sampleRate), Math.floor(to * sampleRate));
  return {
    seconds: samples.length / sampleRate,
    samples,
    /** いちばん大きい値 */
    peakBetween: (from: number, to: number) =>
      between(from, to).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0),
    /** いちばん強く鳴っている高さ（MIDI の番号） */
    pitchBetween: (from: number, to: number) => {
      const part = between(from, to);
      let loudest = { pitch: 0, strength: 0 };
      for (let pitch = 36; pitch <= 108; pitch += 1) {
        const angle = (2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12)) / sampleRate;
        let real = 0;
        let imaginary = 0;
        part.forEach((sample, index) => {
          real += sample * Math.cos(angle * index);
          imaginary += sample * Math.sin(angle * index);
        });
        const strength = Math.hypot(real, imaginary);
        if (strength > loudest.strength) loudest = { pitch, strength };
      }
      return loudest.pitch;
    },
  };
}

/** WAV の1つ目のチャンネルを調べる */
export function readWav(data: Buffer) {
  const bytesPerFrame = data.readUInt16LE(22) * 2;
  const samples = Float32Array.from(
    { length: data.readUInt32LE(40) / bytesPerFrame },
    (_, frame) => data.readInt16LE(44 + frame * bytesPerFrame) / 0x8000,
  );
  return inspectWave(samples, data.readUInt32LE(24));
}

/** MP3 と M4R を、ブラウザに読ませて調べる */
export async function decode(page: Page, data: Buffer) {
  const { dataUrl, sampleRate } = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const context = new OfflineAudioContext(1, 1, 44_100);
    const buffer = await context.decodeAudioData(bytes.buffer);
    // 数の配列のまま渡すと、40秒の音で何秒もかかる
    const reader = new FileReader();
    reader.readAsDataURL(new Blob([buffer.getChannelData(0)]));
    await new Promise((resolve) => (reader.onload = resolve));
    return { dataUrl: reader.result as string, sampleRate: buffer.sampleRate };
  }, data.toString('base64'));
  const raw = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  const samples = Float32Array.from({ length: raw.length / 4 }, (_, index) =>
    raw.readFloatLE(index * 4),
  );
  return inspectWave(samples, sampleRate);
}

/** M4R（中身は MP4）のヘッダーに書かれた長さ */
export function m4rSeconds(data: Buffer): number {
  const header = data.indexOf('mvhd') + 4;
  return data.readUInt32BE(header + 16) / data.readUInt32BE(header + 12);
}

/**
 * 実際に鳴らしたものを調べられるようにして、画面を開き直す。
 * ボタンの表示だけでは、音が鳴り続けていても、別の音が鳴っていても分からない。
 */
export async function listen(page: Page) {
  await page.addInitScript(() => {
    const contexts: AudioContext[] = [];
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        contexts.push(this);
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args) {
      const { sampleRate } = this.buffer!;
      const samples = [...this.buffer!.getChannelData(0)];
      Reflect.set(window, 'played', { samples, sampleRate });
      start.apply(this, args);
    };
    Object.defineProperty(window, 'soundingCount', {
      get: () => contexts.filter((context) => context.state !== 'closed').length,
    });
  });
  await page.reload();
  return {
    /** 閉じていない再生装置の数 */
    soundingCount: () => page.evaluate(() => Reflect.get(window, 'soundingCount')),
    /** 最後に鳴らした波形 */
    played: async () => {
      const { samples, sampleRate } = await page.evaluate(() => Reflect.get(window, 'played'));
      return inspectWave(Float32Array.from(samples), sampleRate);
    },
  };
}
