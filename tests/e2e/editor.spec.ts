import { devices, type Page } from '@playwright/test';
import { DRAFT_KEY } from '../../src/draft';
import { createDemoProject } from '../../src/project';
import { midi, off, on, QUARTER, track } from '../helpers/midi';
import {
  expect,
  FONTS,
  jsonFile,
  listen,
  notesOf,
  openTab,
  pressNote,
  rollOf,
  saved,
  selectedNote,
  test,
  undoFromNotice,
} from './app';

type Point = { x: number; y: number };

/** 小節番号の帯と音名の列を物差しにして、狙ったマスの真ん中を求める */
const locateCell = (page: Page, pitchLabel: string, step: number) =>
  page.locator('.roll').evaluate(
    (roll, target) => {
      const bar = roll.querySelector('.roll-ruler span')!;
      const row = [...roll.querySelectorAll('.roll-labels span')].find(
        (label) => label.textContent === target.pitchLabel,
      )!;
      const cell = bar.getBoundingClientRect().width / 16;
      roll.scrollIntoView({ block: 'center', behavior: 'instant' });
      roll.scrollLeft = target.step * cell - 60;
      roll.scrollTop += row.getBoundingClientRect().top - roll.getBoundingClientRect().top - 120;
      const { top, height } = row.getBoundingClientRect();
      const left = bar.getBoundingClientRect().left + target.step * cell;
      return { left, top, cell, x: left + cell / 2, y: top + height / 2 };
    },
    { pitchLabel, step },
  );

/**
 * 指で触れて、動かし、離す。広さを持たせているのは、携帯のブラウザがその広さの分だけ、
 * 近くの押せる部品へ位置を寄せるため。Playwright の tap は点なので、それが起きない。
 */
async function touch(page: Page, from: Point, to: Point = from) {
  const cdp = await page.context().newCDPSession(page);
  const at = ({ x, y }: Point) => [{ x, y, radiusX: 20, radiusY: 20 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  const moves = from === to ? 0 : 10;
  for (let move = 1; move <= moves; move += 1) {
    const [x, y] = [
      from.x + ((to.x - from.x) * move) / moves,
      from.y + ((to.y - from.y) * move) / moves,
    ];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at({ x, y }) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
for (const [screen, use] of [
  ['PC', { viewport: { width: 1280, height: 720 } }],
  ['携帯', phone],
] as const) {
  test.describe(screen, () => {
    test.use(use);

    const press = (page: Page, point: Point, hasTouch: boolean) =>
      hasTouch ? touch(page, point) : page.mouse.click(point.x, point.y);

    test('押したマスに音符が入る', async ({ page, hasTouch }) => {
      for (const bars of [1, 4, 32]) {
        await page.getByLabel('曲の長さ').selectOption(String(bars));
        const step = bars * 16 - 7;
        const target = await locateCell(page, 'ファ 5', step);
        await press(page, target, hasTouch);

        await expect(selectedNote(page)).toHaveAccessibleName(
          `ファ 5、${bars}小節目の10マス目、長さ 2 マス`,
        );
        const box = (await selectedNote(page).boundingBox())!;
        expect(Math.abs(box.x - target.left)).toBeLessThan(1);
        expect(Math.abs(box.y - target.top)).toBeLessThan(1);
        expect(Math.abs(box.width - target.cell * 2)).toBeLessThan(1);
      }
    });

    test('音符のすぐ隣のマスにも置ける', async ({ page, hasTouch }) => {
      // 最初の曲の「ソ 5」は、5〜6マス目と 11〜12マス目にある
      for (const [step, name] of [
        [3, 'ソ 5、1小節目の4マス目、長さ 1 マス'],
        [12, 'ソ 5、1小節目の13マス目、長さ 2 マス'],
      ] as const) {
        await press(page, await locateCell(page, 'ソ 5', step), hasTouch);
        await expect(selectedNote(page)).toHaveAccessibleName(name);
      }
      await expect(notesOf(page)).toHaveCount(8);
    });

    test('音符を押すと、設定欄が見える所に出る', async ({ page, hasTouch }) => {
      await page.getByRole('button', { name: 'Spark Pop を使う' }).click();
      await press(page, await locateCell(page, 'ソ 5', 2), hasTouch);
      await expect(selectedNote(page)).toHaveAccessibleName(/^ソ 5、1小節目の3マス目/);
      await expect(page.locator('.inspector')).toBeInViewport({ ratio: 1 });
      await expect(selectedNote(page)).toBeInViewport();
      await page.getByRole('button', { name: '削除' }).click();
      await expect(notesOf(page)).toHaveCount(13);
    });

    test('画面が横にはみ出さない', async ({ page }) => {
      await page.getByLabel('曲の長さ').selectOption('32');
      await pressNote(notesOf(page).first());
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });
  });
}

test.describe('指での操作', () => {
  test.use(phone);

  /** 音程のつまみを画面の中央に出し、その上の場所を、左端 0・右端 1 で指せるようにする */
  const showPitchSlider = async (page: Page) => {
    await pressNote(notesOf(page).first());
    const slider = page.getByLabel('音程', { exact: true });
    await slider.evaluate((input) => input.scrollIntoView({ block: 'center' }));
    const { x, y, width, height } = (await slider.boundingBox())!;
    return (ratio: number): Point => ({ x: x + width * ratio, y: y + height / 2 });
  };

  test('つまみの上から縦に送っても、値は変わらない', async ({ page }) => {
    const at = await showPitchSlider(page);
    const scrolled = await page.evaluate(() => scrollY);
    await touch(page, at(0.9), { x: at(0.9).x, y: at(0.9).y + 200 });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(scrolled);
    await expect(selectedNote(page)).toHaveText('ド 5');
  });

  test('つまみを横に動かすと、値が変わる', async ({ page }) => {
    const at = await showPitchSlider(page);
    await touch(page, at(0.5), at(0.9));
    await expect(selectedNote(page)).toHaveText(/ 6$/);
  });

  test('曲を開いたお知らせは、音符や入力欄に重ならず、触れても長引かない', async ({ page }) => {
    await page.clock.install();
    await page.getByRole('button', { name: 'Spark Pop を使う' }).click();
    const notice = page.locator('.notice');
    await expect(notice).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.controls')).toBeInViewport({ ratio: 1 });
    const box = (await notice.boundingBox())!;
    expect(box.y + box.height).toBeLessThan((await page.locator('.controls').boundingBox())!.y);

    await page.clock.runFor(5000);
    await touch(page, { x: box.x + 30, y: box.y + box.height / 2 });
    await expect(notice).toBeVisible();
    await page.clock.runFor(4000);
    // 時計は止まっていないので、長く待つと、延びたお知らせまで消えてしまう
    await expect(notice).toHaveCount(0, { timeout: 1000 });
  });
});

test('サンプルを読み込んでも、元の曲に戻せる', async ({ page }) => {
  await page.getByRole('button', { name: 'Spark Pop を使う' }).click();
  await expect(page.getByLabel('曲名')).toHaveValue('Spark Pop');
  await expect(notesOf(page)).toHaveCount(14);
  await undoFromNotice(page).click();
  await expect(page.getByLabel('曲名')).toHaveValue('新しい着メロ');
  await expect(notesOf(page)).toHaveCount(6);
});

test('−と＋で動かした結果が、読み上げソフトにも伝わる', async ({ page }) => {
  const spoken = page.locator('.notice-area [aria-live]');
  await pressNote(notesOf(page).first());
  for (const [button, text] of [
    ['音程を上げる', 'ド♯ 5'],
    ['後ろへ動かす', '1小節目の2マス目'],
    ['短くする', '1 マス'],
    ['テンポを 5 上げる', 'テンポ 125'],
  ]) {
    await page.getByRole('button', { name: button }).click();
    await expect(spoken).toHaveText(text);
  }
});

test('つまみを動かした間の変化は、1回で元に戻る', async ({ page }) => {
  await pressNote(notesOf(page).first());
  const pitch = page.getByLabel('音程', { exact: true });
  await pitch.focus();
  for (let press = 0; press < 5; press += 1) await page.keyboard.press('ArrowRight');
  await expect(selectedNote(page)).toHaveText('ファ 5');
  await page.keyboard.press('Control+z');
  await expect(selectedNote(page)).toHaveText('ド 5');
  await page.keyboard.press('Control+Shift+z');
  await expect(selectedNote(page)).toHaveText('ファ 5');
});

test('なぞっても、音符は増えない', async ({ page }) => {
  const drag = async (from: Point, to: Point) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 5 });
    await page.mouse.up();
  };
  const note = await locateCell(page, 'ド 5', 0);
  const empty = { x: note.x + note.cell * 6, y: note.y };
  await drag(empty, { x: empty.x + note.cell * 4, y: empty.y });
  await expect(selectedNote(page)).toHaveCount(0);
  await drag(note, empty);
  await expect(selectedNote(page)).toHaveAccessibleName('ド 5、1小節目の1マス目、長さ 2 マス');
  await expect(notesOf(page)).toHaveCount(6);
});

test('キーボードだけで、置く・選ぶ・消すができる', async ({ page }) => {
  await page.getByRole('button', { name: /試聴する/ }).focus();
  await page.keyboard.press('Tab');
  await expect(rollOf(page)).toBeFocused();
  for (const key of ['End', 'ArrowUp', 'Enter']) await page.keyboard.press(key);
  await expect(notesOf(page)).toHaveCount(7);
  await expect(selectedNote(page)).toHaveAccessibleName('ド♯ 5、2小節目の16マス目、長さ 1 マス');
  await page.keyboard.press('Delete');
  await expect(notesOf(page)).toHaveCount(6);
  // 動かしたカーソルの下にある音符が選ばれる
  for (const key of ['ArrowDown', 'Home']) await page.keyboard.press(key);
  await expect(selectedNote(page)).toHaveAccessibleName('ド 5、1小節目の1マス目、長さ 2 マス');
  // 音符の数だけ Tab を押さなくても、次へ抜けられる
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'iPhone 用（M4R）' })).toBeFocused();
});

test('Delete で消えるのは、選んで見えている音符だけ', async ({ page }) => {
  const names = () => notesOf(page).evaluateAll((all) => all.map((note) => note.ariaLabel));
  const before = await names();
  await pressNote(notesOf(page).first());
  // 複製したほうが選ばれるので、消えるのも複製したほう
  await page.getByRole('button', { name: '後ろに複製' }).click();
  await expect(notesOf(page)).toHaveCount(7);
  await rollOf(page).press('Delete');
  expect(await names()).toEqual(before);

  await pressNote(notesOf(page).first());
  await page.getByLabel('位置', { exact: true }).press('End');
  await rollOf(page).press('Delete');
  expect(await names()).toEqual(before.slice(1));
});

test('続けて押すボタンから、フォーカスが外れない', async ({ page }) => {
  await pressNote(notesOf(page).last());
  const duplicate = page.getByRole('button', { name: '後ろに複製' });
  await duplicate.focus();
  for (let press = 0; press < 3; press += 1) await page.keyboard.press('Enter');
  await expect(notesOf(page)).toHaveCount(9);
  await expect(duplicate).toBeFocused();

  const undo = page.getByRole('button', { name: '元に戻す' });
  await undo.focus();
  for (let press = 0; press < 3; press += 1) await page.keyboard.press('Enter');
  await expect(notesOf(page)).toHaveCount(6);
  await expect(undo).toBeDisabled();
  await expect(undo).toBeFocused();
  await expect(page.getByText('元に戻しました')).toBeAttached();

  await pressNote(notesOf(page).first());
  await page.getByRole('button', { name: '削除' }).press('Enter');
  await expect(rollOf(page)).toBeFocused();
});

test('小節を縮めて保存した曲を、開き直して元に戻せる', async ({ page }) => {
  const project = createDemoProject();
  project.notes[5].step = 28;
  const open = page.getByLabel('開く');
  await open.setInputFiles(jsonFile(project));
  await page.getByLabel('曲の長さ').selectOption('1');
  await expect(page.getByText('ほかに 1 音が小節の外にあります')).toBeVisible();

  const { name, data } = await saved(page, '保存');
  expect(name).toBe('新しい着メロ.json');
  await page.getByRole('button', { name: '新規' }).click();
  await expect(notesOf(page)).toHaveCount(0);
  await open.setInputFiles({ name, mimeType: 'application/json', buffer: data });
  await expect(notesOf(page)).toHaveCount(5);
  await page.getByLabel('曲の長さ').selectOption('2');
  await expect(notesOf(page)).toHaveCount(6);
});

test('同じ曲を開き直したら、前に選んだ音符の位置へは送らない', async ({ page }) => {
  const project = { ...createDemoProject(), bars: 16 };
  project.notes.push({ ...project.notes[0], id: 'far', step: 200 });
  const open = page.getByLabel('開く');
  await open.setInputFiles(jsonFile(project));
  await pressNote(notesOf(page).last());
  await expect(selectedNote(page)).toBeVisible();
  await open.setInputFiles(jsonFile(project));
  await expect(selectedNote(page)).toHaveCount(0);
  await expect(notesOf(page).first()).toBeInViewport({ ratio: 1 });
});

test('重なって鳴らない音符は、画面に残したまま知らせる', async ({ page }) => {
  const project = createDemoProject();
  project.notes.push({ ...project.notes[0], id: 'same', length: 1 });
  await page.getByLabel('開く').setInputFiles(jsonFile(project));
  await expect(notesOf(page)).toHaveCount(7);
  await expect(page.getByText('うち 1 音は、同じ高さの音符に重なって鳴りません')).toBeVisible();
});

test('3小節の MIDI を取り込み、保存して開き直せる', async ({ page }) => {
  const low = 36;
  const file = midi([
    track([
      [QUARTER * 9, ...on(low)],
      [QUARTER, ...off(low)],
      [0, ...on(72)],
      [QUARTER, ...off(72)],
    ]),
  ]);
  const open = page.getByLabel('開く');
  await open.setInputFiles({ name: '曲.mid', mimeType: 'audio/midi', buffer: Buffer.from(file) });
  await expect(page.getByLabel('曲の長さ')).toHaveValue('3');
  // 前奏が長くても、既定の音域より低くても、最初の音は送らずに見える
  await expect(notesOf(page).filter({ hasText: 'ド 2' })).toBeInViewport({ ratio: 1 });

  const { data } = await saved(page, '保存');
  await open.setInputFiles({ name: '曲.json', mimeType: 'application/json', buffer: data });
  await expect(page.getByLabel('曲の長さ')).toHaveValue('3');
  await expect(notesOf(page)).toHaveCount(2);
});

test('壊れたファイルを開いても、編集中の曲は残る', async ({ page }) => {
  const broken = { name: '曲.json', mimeType: 'application/json', buffer: Buffer.from('{') };
  await page.getByLabel('開く').setInputFiles(broken);
  await expect(page.getByRole('alert')).toContainText('開けませんでした');
  await expect(notesOf(page)).toHaveCount(6);
  // 次の操作をしたら、済んだ失敗の知らせは消える
  await page.getByLabel('曲の長さ').selectOption('4');
  await expect(page.getByRole('alert')).toBeEmpty();
});

const draftOf = (page: Page) => page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY);

test('閉じて開き直しても、続きから始められる', async ({ page }) => {
  expect(await draftOf(page)).toBeNull();
  await page.getByLabel('曲名').fill('続き');
  await page.reload();
  await expect(page.getByLabel('曲名')).toHaveValue('続き');
  // ブラウザが落ちても残るように、閉じなくても少し待てば保存される
  await page.getByLabel('曲名').fill('その後');
  await expect.poll(() => draftOf(page)).toContain('その後');
});

test('2つのタブで別の曲を作っても、読み込み直して入れ替わらない', async ({ page, context }) => {
  await page.getByLabel('曲名').fill('曲A');
  await expect.poll(() => draftOf(page)).toContain('曲A');
  await expect(page.getByText('このブラウザに自動で残ります')).toBeVisible();

  const other = await openTab(context);
  await expect(other.getByLabel('曲名')).toHaveValue('曲A');
  await other.getByLabel('曲名').fill('曲B');
  await expect(page.getByText('別のタブでも編集しています')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('曲名')).toHaveValue('曲A');
  // 閉じると曲B だけが残るのは、読み込み直した後も変わらない
  await expect(page.getByText('別のタブでも編集しています')).toBeVisible();
});

test('サンプルを続けて試してから閉じても、作っていた曲に戻せる', async ({ page, context }) => {
  /** 下書きが残るのを待って、タブを閉じ、開き直す */
  const reopen = async (tab: Page, name: string) => {
    const savedName = async () => JSON.parse((await draftOf(tab)) ?? 'null')?.project.name;
    await expect.poll(savedName).toBe(name);
    await tab.close();
    const next = await openTab(context);
    await expect(next.getByLabel('曲名')).toHaveValue(name);
    return [next, next.getByLabel('曲名'), next.getByRole('button', { name: '元に戻す' })] as const;
  };
  await page.getByLabel('曲名').fill('時間をかけた曲');
  await page.getByRole('button', { name: 'Spark Pop を使う' }).click();
  let [tab, name, undo] = await reopen(page, 'Spark Pop');
  await tab.getByRole('button', { name: 'Soft Bell を使う' }).click();
  [tab, name, undo] = await reopen(tab, 'Soft Bell');
  await undo.click();
  await expect(name).toHaveValue('時間をかけた曲');
  // 1音だけ戻すつもりだった人が、戻り方に困らないようにする
  await expect(tab.getByText('今までの曲には「やり直す」で戻れます')).toBeVisible();

  // 手を入れた曲は、前の曲に戻してから閉じても無くならない
  await tab.getByRole('button', { name: 'やり直す' }).click();
  await name.fill('手を入れた Soft Bell');
  for (let press = 0; press < 2; press += 1) await undo.click();
  [tab, name, undo] = await reopen(tab, '時間をかけた曲');
  await undo.click();
  await expect(name).toHaveValue('手を入れた Soft Bell');
});

test('書体の配信元が応答しなくても、画面は出る', async ({ page }) => {
  await page.route(FONTS, () => new Promise(() => {}));
  await page.goto('/', { waitUntil: 'commit' });
  await expect(notesOf(page)).toHaveCount(6, { timeout: 3000 });
  await expect(page.getByRole('heading', { name: 'メロディを作る' })).toBeVisible();
});

test('試聴は途中で止められ、終わりまで聴けば自動で止まる', async ({ page }) => {
  const { soundingCount } = await listen(page);
  const play = page.getByRole('button', { name: /試聴する/ });
  const stop = page.getByRole('button', { name: /停止/ });
  await play.click();
  await expect(page.locator('.roll-playhead')).toBeVisible();
  expect(await soundingCount()).toBe(1);
  await stop.click();
  await expect(play).toBeVisible();
  await expect(page.locator('.roll-playhead')).toHaveCount(0);
  // 4秒の曲が自然に鳴り終わる前に見る
  await expect.poll(soundingCount, { timeout: 1000 }).toBe(0);

  await page.getByLabel('曲の長さ').selectOption('1');
  await play.click();
  await expect(stop).toBeVisible();
  await expect(play).toBeVisible();
  await expect.poll(soundingCount).toBe(0);
});

test('iPhone の消音モードでも、試聴の音が出るようにする', async ({ page }) => {
  // iOS Safari だけにある仕組みなので、代わりのものを置いて、設定するところまでを確かめる
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
  });
  await page.reload();
  const sessionType = () => page.evaluate(() => Reflect.get(navigator, 'audioSession').type);
  // 開いただけで、ほかのアプリの音楽を止めない
  expect(await sessionType()).toBe('auto');
  await page.getByRole('button', { name: /試聴する/ }).click();
  await expect.poll(sessionType).toBe('playback');
});

test('曲を差し替えたら、前の曲は止まる', async ({ page }) => {
  const { soundingCount } = await listen(page);
  // 自然に鳴り終わったのと見分けられるように、長い曲にする
  await page.getByLabel('曲の長さ').selectOption('32');
  await page.getByRole('button', { name: /試聴する/ }).click();
  await expect(page.locator('.roll-playhead')).toBeVisible();
  await page.getByRole('button', { name: 'Spark Pop を使う' }).click();
  await expect(page.getByRole('button', { name: /試聴する/ })).toBeVisible();
  await expect.poll(soundingCount, { timeout: 1000 }).toBe(0);
});

test('テンポは直接打ち込め、範囲の外は収める', async ({ page }) => {
  const field = page.getByLabel('テンポ', { exact: true });
  // 打ち直して同じ値に戻しただけなら、「元に戻す」は増えない
  await field.fill('12');
  await field.fill('120');
  await field.press('Enter');
  await expect(page.getByRole('button', { name: '元に戻す' })).toBeDisabled();

  for (const [typed, shown] of [
    ['１３８', '138'],
    ['999', '240'],
    ['', '240'],
    ['abc', '240'],
  ]) {
    await field.fill(typed);
    await field.press('Enter');
    await expect(field).toHaveValue(shown);
  }
  await expect(page.getByText('「abc」は読めないので、元の値に戻しました')).toBeVisible();
});

test('randomUUID が無い環境（http で開いた端末）でも音符を足せる', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined });
  });
  await page.reload();
  const { x, y } = await locateCell(page, 'ファ 5', 20);
  await page.mouse.click(x, y);
  await expect(notesOf(page)).toHaveCount(7);
});
