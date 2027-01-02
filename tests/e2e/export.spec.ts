import type { Page } from '@playwright/test';
import { createDemoProject, secondsPerStep } from '../../src/project';
import { encodeWav } from '../../src/wav';
import { decode, expect, jsonFile, listen, m4rSeconds, notesOf, readWav, saved } from './app';
import { test, undoFromNotice } from './app';

/** 変換エンジン（約10MB）の取得と変換を含むので、長めに待つ */
const CONVERSION_TIMEOUT_MS = 90_000;
const ENGINE_URL = 'https://unpkg.com/**';
const IPHONE = 'iPhone 用（M4R）';
const ANDROID = 'Android 用（MP3）';

/** 40秒ちょうどの曲。最初の約3秒と、最後のマスだけが鳴る */
const fortySecondSong = () => {
  const project = { ...createDemoProject(), name: '40秒', bpm: 96, bars: 16 };
  project.notes[5].step = 254;
  return project;
};

test('試聴した曲を、そのまま WAV で保存できる', async ({ page }) => {
  const { played } = await listen(page);
  const { name, data } = await saved(page, 'WAV');
  expect(name).toBe('新しい着メロ.wav');
  const wav = readWav(data);
  // 曲の4秒と、最後の音が切れないための余白 0.5秒
  expect(wav.seconds).toBeCloseTo(4.5, 3);
  expect(wav.peakBetween(0, 4.5)).toBeGreaterThan(0.3);
  expect(wav.peakBetween(0, 4.5)).toBeLessThan(0.95);

  const { bpm, notes } = createDemoProject();
  for (const { pitch, step, length } of notes) {
    const start = step * secondsPerStep(bpm);
    const end = start + length * secondsPerStep(bpm);
    expect(wav.pitchBetween(start + 0.02, end - 0.03), `${start}秒の音`).toBe(pitch);
  }

  await page.getByRole('button', { name: /試聴する/ }).click();
  await expect(page.locator('.roll-playhead')).toBeVisible();
  const { samples } = await played();
  expect(samples).toHaveLength(wav.samples.length);
  const difference = samples.reduce(
    (most, sample, index) => Math.max(most, Math.abs(sample - wav.samples[index])),
    0,
  );
  // 16bit に丸めた分だけの差
  expect(difference).toBeLessThan(1 / 0x4000);
});

test('長い音に別の音が重なっても、途切れずに書き出される', async ({ page }) => {
  // 1マス 0.375秒。12秒の音に、5.25〜6.75秒と 9〜12秒の音が重なる
  const long = { id: 'a', pitch: 60, step: 0, length: 32, velocity: 0.8 };
  const notes = [
    long,
    { ...long, id: 'b', pitch: 72, step: 14, length: 4 },
    { ...long, id: 'c', pitch: 76, step: 24, length: 8 },
  ];
  await page
    .getByLabel('開く')
    .setInputFiles(jsonFile({ name: '長い音', bpm: 40, bars: 2, notes }));
  const { peakBetween } = readWav((await saved(page, 'WAV')).data);
  const alone = peakBetween(1, 2);
  expect(alone).toBeGreaterThan(0.1);
  for (let at = 0; at < 12; at += 0.5) {
    expect(peakBetween(at, at + 0.5), `${at}秒から`).toBeGreaterThan(alone * 0.98);
  }
  expect(peakBetween(5.5, 6.5)).toBeGreaterThan(alone * 1.5);
  expect(peakBetween(7, 8.5)).toBeLessThan(alone * 1.02);
  expect(peakBetween(12, 12.5)).toBeLessThan(0.001);
});

test('同じ高さの音が重なっても、大きくならない', async ({ page }) => {
  // 前の1秒は同じ高さの音が2つ、途中からは3つ重なる。後の1秒は、重なりの無い音
  const first = { id: 'a', pitch: 72, step: 0, length: 8, velocity: 0.8 };
  const notes = [
    first,
    { ...first, id: 'b' },
    { ...first, id: 'c', step: 3, length: 2 },
    { ...first, id: 'd', pitch: 76, step: 8 },
  ];
  await page
    .getByLabel('開く')
    .setInputFiles(jsonFile({ name: '重なり', bpm: 120, bars: 1, notes }));
  const { peakBetween } = readWav((await saved(page, 'WAV')).data);
  const alone = peakBetween(1.1, 1.9);
  expect(peakBetween(0.05, 0.35)).toBeCloseTo(alone, 2);
  expect(peakBetween(0.4, 0.6)).toBeCloseTo(alone, 2);
  expect(peakBetween(0.7, 0.95)).toBeCloseTo(alone, 2);
});

test('MP3 と iPhone 用の M4R に変換できる', async ({ page }) => {
  test.setTimeout(CONVERSION_TIMEOUT_MS);
  await page.getByLabel('開く').setInputFiles(jsonFile(fortySecondSong()));
  const wav = readWav((await saved(page, 'WAV')).data);
  const m4r = await saved(page, IPHONE);
  expect(m4r.name).toBe('40秒.m4r');
  expect(m4r.data.toString('latin1', 4, 12)).toBe('ftypM4A ');
  // 40秒を少しでも超えると、iPhone が着信音として受け付けない
  expect(m4rSeconds(m4r.data)).toBeLessThanOrEqual(40);
  expect(m4rSeconds(m4r.data)).toBeGreaterThan(39.9);
  const mp3 = await saved(page, ANDROID);
  expect(mp3.name).toBe('40秒.mp3');

  for (const { name, data } of [m4r, mp3]) {
    const { peakBetween, pitchBetween } = await decode(page, data);
    expect(pitchBetween(0.1, 0.3), name).toBe(72);
    // 試聴と同じ大きさのまま、最初から最後まで入っている
    expect(peakBetween(0, 2) / wav.peakBetween(0, 2), name).toBeCloseTo(1, 1);
    expect(peakBetween(10, 30), name).toBeLessThan(0.01);
    expect(peakBetween(39.7, 40) / wav.peakBetween(39.7, 40), name).toBeCloseTo(1, 1);
  }
});

test('長すぎる曲は、理由を示して M4R だけを止める', async ({ page }) => {
  const m4r = page.getByRole('button', { name: IPHONE });
  await page.getByLabel('開く').setInputFiles(jsonFile(fortySecondSong()));
  await expect(page.getByText('29 秒を超える着信音は、パソコンから')).toBeVisible();
  await expect(m4r).toBeEnabled();
  await page.getByLabel('テンポ', { exact: true }).fill('95');
  await page.getByLabel('テンポ', { exact: true }).press('Enter');
  await expect(page.getByText('iPhone の着信音は 40 秒までです')).toBeVisible();
  await expect(page.getByText('WAV に書き出してから')).toBeVisible();
  await expect(m4r).toBeDisabled();
  await expect(page.getByRole('button', { name: ANDROID })).toBeEnabled();
});

test('通信に失敗しても、つながれば変換し直せる', async ({ page }) => {
  test.setTimeout(CONVERSION_TIMEOUT_MS);
  await page.route(ENGINE_URL, (route) => route.abort());
  await page.getByRole('button', { name: ANDROID }).click();
  await expect(page.getByRole('alert')).toContainText('変換できませんでした');
  await page.unroute(ENGINE_URL);
  expect((await saved(page, ANDROID)).name).toBe('新しい着メロ.mp3');
});

test('何度変換しても、画面が落ちない', async ({ page }) => {
  test.setTimeout(CONVERSION_TIMEOUT_MS);
  await page
    .getByLabel('開く')
    .setInputFiles(jsonFile({ ...createDemoProject(), bpm: 240, bars: 1 }));
  for (let count = 0; count < 70; count += 1) {
    await saved(page, ANDROID);
    // 1秒に10回を超えて保存すると、ブラウザが連続ダウンロードとして止める
    await page.waitForTimeout(100);
  }
});

test('変換エンジンが、どこまで届いたかを見せる', async ({ page }) => {
  // 全体の4分の1が届いたところで止まる、遅い通信の代わり
  await page.addInitScript(() => {
    window.fetch = async (input) =>
      new Response(
        new ReadableStream({
          start: (controller) => {
            if (String(input).endsWith('.wasm')) controller.enqueue(new Uint8Array(8_100_000));
          },
        }),
      );
  });
  await page.reload();
  await page.getByRole('button', { name: ANDROID }).click();
  await expect(page.getByRole('progressbar')).toHaveJSProperty('value', 0.25);
});

test('通信が固まったら、待ち続けずに知らせる', async ({ page }) => {
  await page.clock.install();
  await page.route(ENGINE_URL, () => new Promise(() => {}));
  await page.getByRole('button', { name: ANDROID }).click();
  await expect(page.getByText('変換エンジンを準備しています')).toBeVisible();
  await page.clock.fastForward(15_000);
  await expect(page.getByRole('alert')).toBeEmpty();
  await page.clock.fastForward(10_000);
  await expect(page.getByRole('alert')).toContainText('変換できませんでした');
  await expect(page.getByRole('button', { name: ANDROID })).toBeEnabled();
});

/** 1秒ごとに高さの変わる音声ファイル */
const audioFile = async (name: string, pitches: number[], sampleRate = 44_100) => {
  const samples = Float32Array.from({ length: sampleRate * pitches.length }, (_, index) => {
    const frequency = 440 * 2 ** ((pitches[Math.floor(index / sampleRate)] - 69) / 12);
    return 0.4 * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  });
  const wav = await encodeWav({ channels: [samples], sampleRate }).arrayBuffer();
  return { name, mimeType: 'audio/wav', buffer: Buffer.from(wav) };
};
/** 70秒の音声 */
const longAudioFile = () => audioFile('長い曲.wav', new Array<number>(70).fill(69), 8000);
const clipOf = (page: Page) => page.getByRole('region', { name: '録音や音声ファイルから作る' });
/** 選んでいる範囲の、開始と終了 */
const rangeOf = (page: Page) =>
  Promise.all(
    ['開始の秒数', '終了の秒数'].map(async (label) =>
      Number(await page.getByLabel(label).inputValue()),
    ),
  );
const type = async (page: Page, label: string, text: string) => {
  await page.getByLabel(label).fill(text);
  await page.getByLabel(label).press('Enter');
};

test('音声の選んだ範囲だけを、指定した音量で保存できる', async ({ page }) => {
  const { played } = await listen(page);
  await page
    .getByLabel('音声ファイルを選ぶ')
    .setInputFiles(await audioFile('song.v1.wav', [69, 76, 81]));
  await type(page, '開始の秒数', '0.5');
  await type(page, '終了の秒数', '２．２５');
  // 5% 刻みなので、10回で 50% になる
  await page.getByLabel('音量').focus();
  for (let press = 0; press < 10; press += 1) await page.keyboard.press('ArrowLeft');

  const { name, data } = await saved(page, 'WAV', clipOf(page));
  // 元のファイルと取り違えない名前にする
  expect(name).toBe('song.v1-ringtone.wav');
  const wav = readWav(data);
  expect(wav.seconds).toBeCloseTo(1.75, 3);
  expect(wav.peakBetween(0, 1.75)).toBeCloseTo(0.5, 2);
  expect(wav.pitchBetween(0.1, 0.45)).toBe(69);
  expect(wav.pitchBetween(0.55, 1.45)).toBe(76);
  expect(wav.pitchBetween(1.52, 1.72)).toBe(81);

  await type(page, '開始の秒数', '1.2');
  await page.getByRole('button', { name: '選んだ 1.05 秒を試聴' }).click();
  // 鳴らし始めてからの秒数ではなく、元の音声のどこが鳴っているかを出す
  const time = clipOf(page).locator('.time-display');
  await expect(time).toContainText('♪');
  expect(await time.textContent()).toMatch(/^♪[12]\.\d\/.*2\.3 秒$/);
  expect((await played()).pitchBetween(0.1, 0.7)).toBe(76);
});

test('長い音声は、はじめの 29秒を選んで始める', async ({ page }) => {
  await page.getByLabel('音声ファイルを選ぶ').setInputFiles(await longAudioFile());
  const clip = clipOf(page);
  const m4r = clip.getByRole('button', { name: IPHONE });
  await expect(page.getByLabel('終了の秒数')).toHaveValue('29.00');
  await expect(clip.getByText('パソコンから')).toHaveCount(0);

  // 40秒ちょうどまでは書き出せる
  await type(page, '終了の秒数', '1:04.04');
  await expect(m4r).toBeDisabled();
  await type(page, '開始の秒数', '24.04');
  await expect(clip.getByRole('button', { name: '選んだ 40.00 秒を試聴' })).toBeVisible();
  await expect(clip.getByText('パソコンから')).toBeVisible();
  await expect(m4r).toBeEnabled();
});

test('切り出しの Ctrl+Z で、見えていないメロディや曲名は変わらない', async ({ page }) => {
  await page.getByLabel('音声ファイルを選ぶ').setInputFiles(await longAudioFile());
  await page.getByLabel('曲の長さ').selectOption('4');
  await page.getByLabel('曲名').press('End');
  await page.getByLabel('曲名').pressSequentially('と続き');
  await type(page, '終了の秒数', '20');
  await page.getByLabel('音量').press('Home');
  await expect(clipOf(page).getByText('0%')).toBeVisible();

  await page.getByLabel('音量').press('Control+z');
  await expect(clipOf(page).getByText('100%')).toBeVisible();
  await page.getByLabel('終了の秒数').press('Control+z');
  expect(await rangeOf(page)).toEqual([0, 29]);
  // 戻せるものが無くなった後も、ブラウザが曲名のほうを戻すことはない
  await page.getByLabel('音量').press('Control+z');
  await expect(page.getByLabel('曲名')).toHaveValue('新しい着メロと続き');
  await expect(page.getByLabel('曲の長さ')).toHaveValue('4');
  await expect(notesOf(page)).toHaveCount(6);
  await page.getByLabel('音量').press('Control+y');
  expect(await rangeOf(page)).toEqual([0, 20]);
});

test('開始を動かしても、選ぶ長さは勝手に変わらない', async ({ page }) => {
  await page.getByLabel('音声ファイルを選ぶ').setInputFiles(await longAudioFile());
  /** 「開始」のつまみを、左端 0・右端 1 で指した場所を順に通るように動かす */
  const drag = async (...ratios: number[]) => {
    const slider = page.getByLabel('開始', { exact: true });
    await slider.scrollIntoViewIfNeeded();
    const { x, y, width, height } = (await slider.boundingBox())!;
    const [first, ...rest] = ratios.map((ratio) => x + 8 + (width - 16) * ratio);
    await page.mouse.move(first, y + height / 2);
    await page.mouse.down();
    for (const to of rest) await page.mouse.move(to, y + height / 2, { steps: 8 });
    await page.mouse.up();
  };
  const [clip, seconds] = [clipOf(page), page.getByLabel('終了の秒数')];
  await drag(0, 0.3);
  expect((await rangeOf(page))[0]).toBeCloseTo(21, 0);
  await expect(clip.getByRole('button', { name: '選んだ 29.00 秒を試聴' })).toBeVisible();

  // 終了を決めた後は、途中で終了を通り過ぎて戻っても、決めた終了のまま
  await type(page, '終了の秒数', '35');
  await drag(0.3, 0.8, 0.2);
  await expect(seconds).toHaveValue('35.00');
  expect((await rangeOf(page))[0]).toBeCloseTo(14, 0);
  await clip.getByRole('button', { name: '元に戻す' }).click();
  await expect(seconds).toHaveValue('35.00');
  expect((await rangeOf(page))[0]).toBeCloseTo(21, 0);
});

test('切り出しは、打ち間違えても、閉じても、別のファイルを選んでも戻せる', async ({ page }) => {
  const file = await longAudioFile();
  const clip = clipOf(page);
  await page.getByLabel('音声ファイルを選ぶ').setInputFiles(file);
  await expect(clip.getByText('自動で残ります')).toBeVisible();
  await type(page, '終了の秒数', '20');
  // 1時間12分5秒と読まれて、音声の終わりまで飛ぶ
  await type(page, '開始の秒数', '1:12:5');
  expect(await rangeOf(page)).toEqual([69.95, 70]);
  await clip.getByRole('button', { name: '元に戻す' }).click();
  expect(await rangeOf(page)).toEqual([0, 20]);
  await type(page, '開始の秒数', 'いちばん最初');
  await expect(page.getByText('「いちばん最初」は読めないので、元の値に戻しました')).toBeVisible();

  await type(page, '開始の秒数', '0:12.5');
  await page.reload();
  await page.getByLabel('音声ファイルを選ぶ').setInputFiles(file);
  await expect(page.getByText('前に選んだ範囲から続けられます')).toBeVisible();
  expect(await rangeOf(page)).toEqual([12.5, 20]);
  await expect(undoFromNotice(page)).toHaveCount(0);

  await page
    .getByLabel('別のファイルを選ぶ')
    .setInputFiles(await audioFile('別の曲.wav', [69, 69], 8000));
  await expect(clip.getByText('全体 2.00 秒')).toBeVisible();
  await undoFromNotice(page).click();
  await expect(clip.getByText('全体 70.00 秒')).toBeVisible();
  expect(await rangeOf(page)).toEqual([12.5, 20]);
});

test('別の音声に替えたら、前の音声は止まる', async ({ page }) => {
  const { soundingCount } = await listen(page);
  await page.getByLabel('音声ファイルを選ぶ').setInputFiles(await longAudioFile());
  await page.getByRole('button', { name: '選んだ 29.00 秒を試聴' }).click();
  await expect.poll(soundingCount).toBe(1);
  await page
    .getByLabel('別のファイルを選ぶ')
    .setInputFiles(await audioFile('別の曲.wav', [69, 69], 8000));
  await expect(page.getByRole('button', { name: '選んだ 2.00 秒を試聴' })).toBeVisible();
  await expect.poll(soundingCount, { timeout: 1000 }).toBe(0);
});

test('音声の欄で MIDI を選んだら、「開く」を案内する', async ({ page }) => {
  await page
    .getByLabel('音声ファイルを選ぶ')
    .setInputFiles({ name: '曲.mid', mimeType: 'audio/midi', buffer: Buffer.from('MThd') });
  await expect(page.getByRole('alert')).toContainText('画面の上の「開く」で選んでください');
});
