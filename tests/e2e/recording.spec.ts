import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeWav } from '../../src/wav';
import { decode, expect, FONTS, readWav, saved, test as base, undoFromNotice } from './app';

const PITCH = 76;

/**
 * 本物の録音の代わりに、決まった高さの音が鳴り続けるマイクをつないだブラウザ。
 * 実際の録音と同じ道（許可、MediaRecorder、読み込み）を通る。
 */
const test = base.extend<
  { mic: Page; volume: number },
  { withMic: (v: number) => Promise<BrowserContext> }
>({
  volume: [0.3, { option: true }],
  withMic: [
    async ({}, use) => {
      const closers: (() => Promise<void>)[] = [];
      await use(async (volume) => {
        const folder = await mkdtemp(join(tmpdir(), 'mic-'));
        const sampleRate = 48_000;
        const frequency = 440 * 2 ** ((PITCH - 69) / 12);
        const tone = Float32Array.from(
          { length: sampleRate * 10 },
          (_, index) => volume * Math.sin((2 * Math.PI * frequency * index) / sampleRate),
        );
        const wav = encodeWav({ channels: [tone], sampleRate });
        await writeFile(join(folder, 'mic.wav'), Buffer.from(await wav.arrayBuffer()));
        const browser = await chromium.launch({
          env: { ...process.env, LANG: 'C.UTF-8' },
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            `--use-file-for-fake-audio-capture=${join(folder, 'mic.wav')}`,
          ],
        });
        closers.push(async () => {
          await browser.close();
          await rm(folder, { recursive: true });
        });
        return browser.newContext({
          viewport: { width: 1280, height: 800 },
          permissions: ['microphone'],
        });
      });
      for (const close of closers) await close();
    },
    { scope: 'worker' },
  ],
  mic: async ({ withMic, volume, baseURL }, use) => {
    const context = await withMic(volume);
    const page = await context.newPage();
    const failures: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));
    await page.route(FONTS, (route) => route.abort());
    await page.goto(baseURL!);
    await use(page);
    expect(failures).toEqual([]);
    await context.close();
  },
});

/** 1秒の音声ファイル */
const tone = {
  name: '別の音.wav',
  mimeType: 'audio/wav',
  buffer: Buffer.from(
    await encodeWav({
      channels: [new Float32Array(8000).fill(0.1)],
      sampleRate: 8000,
    }).arrayBuffer(),
  ),
};
/** 次の音声の読み込みだけを、遅らせるか失敗させる */
const spoilNextDecode = (page: Page, how: 'slow' | 'fail') =>
  page.evaluate((kind) => {
    const original = AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
      AudioContext.prototype.decodeAudioData = original;
      if (kind === 'fail') throw new DOMException('', 'EncodingError');
      const context = new AudioContext();
      const buffer = await original.call(context, data);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return buffer;
    };
  }, how);
const panelOf = (page: Page) => page.getByRole('region', { name: '録音や音声ファイルから作る' });
const recorderOf = (page: Page) => page.getByRole('group', { name: '録音' });
const record = async (page: Page, seconds: number) => {
  await page.getByRole('button', { name: '録音する' }).click();
  await page.getByRole('button', { name: '録音を始める' }).click();
  await expect
    .poll(
      async () => {
        const shown = await recorderOf(page).locator('.time-display').textContent();
        return Number(/[\d.]+/.exec(shown!)![0]);
      },
      { intervals: [50] },
    )
    .toBeGreaterThan(seconds);
  await page.getByRole('button', { name: '録音を終える' }).click();
  await expect(recorderOf(page)).toHaveCount(0);
};

test('マイクで録音した音を、切り出して保存できる', async ({ mic: page }) => {
  await record(page, 1.5);
  await expect(page.locator('.notice')).toContainText('秒を録音しました');
  await expect(panelOf(page)).toBeFocused();

  const wav = readWav((await saved(page, 'WAV', panelOf(page))).data);
  expect(wav.seconds).toBeGreaterThan(1.3);
  expect(wav.pitchBetween(0.4, 1.2)).toBe(PITCH);

  // 録音したままのファイルも保存でき、選び直すと同じ範囲から続けられる
  await page.getByLabel('開始の秒数').fill('0.5');
  await page.getByLabel('開始の秒数').press('Enter');
  const recording = await saved(page, '録音を保存');
  expect(recording.name).toMatch(/^録音 \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.webm$/);
  expect((await decode(page, recording.data)).pitchBetween(0.4, 1.2)).toBe(PITCH);
  await page.reload();
  await page
    .getByLabel('音声ファイルを選ぶ')
    .setInputFiles({ name: recording.name, mimeType: 'audio/webm', buffer: recording.data });
  await expect(page.getByLabel('開始の秒数')).toHaveValue('0.50');
});

test('録音の前に、入力を選んで音の大きさを確かめられる', async ({ mic: page }) => {
  await page.getByRole('button', { name: '録音する' }).click();
  const input = recorderOf(page).getByRole('combobox', { name: '入力' });
  await expect(input.locator('option')).not.toHaveCount(0);
  const other = (await input.locator('option').last().getAttribute('value'))!;
  await input.focus();
  await input.selectOption(other);
  await expect(input).toHaveValue(other);
  await expect(input).toBeFocused();
  const level = recorderOf(page).locator('.level > span');
  // 0.3 は -10.5 デシベルで、60デシベルの目盛りの 83%
  await expect
    .poll(async () => Number((await level.evaluate((bar) => bar.style.scale)).split(' ')[0]))
    .toBeGreaterThan(0.7);
  await expect(page.getByText('音が割れています')).toHaveCount(0);
  await page.getByRole('button', { name: 'やめる' }).click();
  await expect(recorderOf(page)).toHaveCount(0);
  await expect(panelOf(page)).toBeFocused();
});

test('取り直しても、前の録音へ何回でも戻れる', async ({ mic: page }) => {
  const lengths: string[] = [];
  const length = page.locator('.clip-name span');
  for (const seconds of [0.6, 1.2, 1.8]) {
    await record(page, seconds);
    await expect(length).not.toHaveText(lengths.at(-1) ?? '');
    lengths.push((await length.textContent())!);
  }
  await undoFromNotice(page).click();
  await expect(length).toHaveText(lengths[1]);
  await panelOf(page).getByRole('button', { name: '元に戻す' }).click();
  await expect(length).toHaveText(lengths[0]);
});

test('保存していない録音があれば、閉じる前に確かめる', async ({ mic: page }) => {
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  await record(page, 0.5);
  await expect(page.getByText('自動では残りません')).toBeVisible();
  // 別のファイルを選んだ後も、録音は「元に戻す」の中に残っている
  await page.getByLabel('別のファイルを選ぶ').setInputFiles(tone);
  await expect(page.getByText('全体 1.00 秒')).toBeVisible();
  await page.reload();
  expect(asked).toEqual(['beforeunload']);
  await record(page, 0.5);
  await saved(page, '録音を保存');
  await expect(page.getByText('録音はファイルに保存しました')).toBeVisible();
  await page.reload();
  expect(asked).toHaveLength(1);
});

test('途中で機器が外れても、そこまでの録音を受け取れる', async ({ mic: page }) => {
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const original = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      Reflect.set(window, 'track', stream.getAudioTracks()[0]);
      return stream;
    };
  });
  await page.getByRole('button', { name: '録音する' }).click();
  await page.getByRole('button', { name: '録音を始める' }).click();
  await page.waitForTimeout(800);
  await page.evaluate(() => Reflect.get(window, 'track').dispatchEvent(new Event('mute')));
  await expect(page.getByText('マイクの音が届いていません')).toBeVisible();
  // 止めただけでは「外れた」の知らせが出ないので、ブラウザの代わりに送る
  await page.evaluate(() => {
    const track = Reflect.get(window, 'track') as MediaStreamTrack;
    track.stop();
    track.dispatchEvent(new Event('ended'));
  });
  await expect(page.locator('.notice')).toContainText('秒を録音しました');
});

test.describe('大きすぎる音', () => {
  test.use({ volume: 1 });
  test('音が割れていることを、録音の前に知らせる', async ({ mic: page }) => {
    await page.getByRole('button', { name: '録音する' }).click();
    await expect(page.getByText('音が割れています')).toBeVisible();
  });
});

test('マイクを許可しなかったら、直し方を知らせる', async ({ page }) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('', 'NotAllowedError'));
  });
  await page.getByRole('button', { name: '録音する' }).click();
  await expect(page.getByRole('alert')).toContainText('マイクを許可してください');
  await expect(recorderOf(page)).toHaveCount(0);
});

test('許可を待つ間にやめたら、後から許可してもマイクを使わない', async ({ page }) => {
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((resolve) => {
        const stream = new AudioContext().createMediaStreamDestination().stream;
        Reflect.set(window, 'allow', () => resolve(stream));
        Reflect.set(window, 'stream', stream);
      });
  });
  await page.getByRole('button', { name: '録音する' }).click();
  await page.getByRole('button', { name: 'やめる' }).click();
  await page.evaluate(() => Reflect.get(window, 'allow')());
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, 'stream').getAudioTracks()[0].readyState as string),
    )
    .toBe('ended');
  await expect(recorderOf(page)).toHaveCount(0);
});

test('録音を読み込む間に別のファイルを選んでも、録音へ戻れる', async ({ mic: page }) => {
  await spoilNextDecode(page, 'slow');
  await record(page, 0.6);
  await page.getByLabel(/ファイルを選ぶ|読み込んでいます/).setInputFiles(tone);
  await expect(page.getByText('全体 1.00 秒')).toBeVisible();
  await panelOf(page).getByRole('button', { name: '元に戻す' }).click();
  await expect(page.getByText('自動では残りません')).toBeVisible();
});

test('録音を読み込めなくても、ファイルには残せる', async ({ mic: page }) => {
  await spoilNextDecode(page, 'fail');
  await record(page, 0.6);
  await expect(page.getByRole('alert')).toContainText('録音を保存');
  const { name, data } = await saved(page, '録音を保存');
  expect(name).toMatch(/\.webm$/);
  expect((await decode(page, data)).seconds).toBeGreaterThan(0.4);
  await expect(page.getByText('読み込めなかった録音')).toHaveCount(0);
});

test('続けて2回押しても、録音は始まったままになる', async ({ mic: page }) => {
  await page.getByRole('button', { name: '録音する' }).click();
  await page.getByRole('button', { name: '録音を始める' }).dblclick();
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: '録音を終える' })).toBeVisible();
});

test('録音が自動で終わっても、ほかの欄での入力を邪魔しない', async ({ mic: page }) => {
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const original = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      Reflect.set(window, 'track', stream.getAudioTracks()[0]);
      return stream;
    };
  });
  await page.getByRole('button', { name: '録音する' }).click();
  await page.getByRole('button', { name: '録音を始める' }).click();
  await page.getByLabel('曲名').focus();
  await page.waitForTimeout(600);
  await page.evaluate(() => (Reflect.get(window, 'track') as MediaStreamTrack).stop());
  await expect(page.locator('.notice')).toContainText('秒を録音しました');
  await expect(page.getByLabel('曲名')).toBeFocused();
});

test('準備の途中で失敗したら、マイクを放す', async ({ mic: page }) => {
  await page.evaluate(() => {
    AudioContext.prototype.createMediaStreamSource = (stream) => {
      Reflect.set(window, 'stream', stream);
      throw new DOMException('', 'NotSupportedError');
    };
  });
  await page.getByRole('button', { name: '録音する' }).click();
  await expect(page.getByRole('alert')).toContainText('使えませんでした');
  expect(
    await page.evaluate(() => Reflect.get(window, 'stream').getAudioTracks()[0].readyState),
  ).toBe('ended');
});

test('入力の切り替えが重なっても、録音できる状態を保ち、終わったら元に戻す', async ({ page }) => {
  await page.evaluate(() => {
    const session = { type: 'playback' };
    Object.defineProperty(navigator, 'audioSession', { value: session });
    const allows: (() => void)[] = [];
    Reflect.set(window, 'allows', allows);
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((resolve) =>
        allows.push(() => resolve(new AudioContext().createMediaStreamDestination().stream)),
      );
  });
  const allow = (index: number) =>
    page.evaluate((at) => Reflect.get(window, 'allows')[at](), index);
  const session = () => page.evaluate(() => Reflect.get(navigator, 'audioSession').type as string);
  await page.getByRole('button', { name: '録音する' }).click();
  await page.getByRole('button', { name: 'やめる' }).click();
  await page.getByRole('button', { name: '録音する' }).click();
  await allow(1);
  await allow(0);
  await expect(page.getByText('マイクの準備をしています')).toHaveCount(0);
  await page.waitForTimeout(100);
  expect(await session()).toBe('play-and-record');
  await page.getByRole('button', { name: 'やめる' }).click();
  expect(await session()).toBe('playback');
});

test('録音の仕組みが無いブラウザでも、画面は消えず、理由を知らせる', async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }));
  await page.getByRole('button', { name: '録音する' }).click();
  await expect(page.getByRole('alert')).toContainText('https');
  await expect(panelOf(page)).toBeVisible();
});
