import { describe, expect, it } from 'vitest';
import { createHistory, pushHistory, redo, undo } from '../../src/history';

/** 中身を value に変える編集 */
const to =
  <T>(value: T) =>
  () =>
    value;

describe('履歴', () => {
  it('元に戻して、やり直せる', () => {
    const edited = pushHistory(pushHistory(createHistory('a'), to('b')), to('c'));
    expect(undo(edited).present).toBe('b');
    expect(undo(undo(edited)).present).toBe('a');
    expect(redo(undo(edited)).present).toBe('c');
  });

  it('戻せるものが無いときは何もしない', () => {
    const history = createHistory('a');
    expect(undo(history)).toBe(history);
    expect(redo(history)).toBe(history);
  });

  it('戻したあとに編集すると、やり直しの先は消える', () => {
    const history = pushHistory(undo(pushHistory(createHistory('a'), to('b'))), to('c'));
    expect(redo(history)).toBe(history);
    expect(undo(history).present).toBe('a');
  });

  it('つまみを動かしている間の変化は、1回で元に戻る', () => {
    let history = createHistory(0);
    [1, 2, 3].forEach((value, index) => {
      history = pushHistory(history, to(value), { key: 'pitch', at: index * 100 });
    });
    expect(history.present).toBe(3);
    expect(undo(history).present).toBe(0);
  });

  it('つまみを動かしている間は、動かし始めたときの状態から計算する', () => {
    // 途中で通り過ぎた値が残ると、同じ所で離しても、動かし方しだいで結果が変わる
    const move = (value: number) => (seen: number[]) => [...seen, value];
    let history = createHistory([0]);
    [1, 2, 3].forEach((value, index) => {
      history = pushHistory(history, move(value), { key: 'start', at: index * 100 });
    });
    expect(history.present).toEqual([0, 3]);
  });

  it('時間が空いたときと、別のつまみのときは分ける', () => {
    const first = pushHistory(createHistory(0), to(1), { key: 'pitch', at: 0 });
    expect(undo(pushHistory(first, to(2), { key: 'pitch', at: 5000 })).present).toBe(1);
    expect(undo(pushHistory(first, to(2), { key: 'step', at: 10 })).present).toBe(1);
  });

  it('元に戻した直後の編集は、前の編集とまとめない', () => {
    const first = pushHistory(createHistory(0), to(1), { key: 'pitch', at: 0 });
    const second = pushHistory(undo(first), to(2), { key: 'pitch', at: 10 });
    expect(undo(second).present).toBe(0);
  });

  it('古い記録から捨てて、増え続けないようにする', () => {
    let history = createHistory(0);
    for (let value = 1; value <= 500; value += 1) history = pushHistory(history, to(value));
    expect(history.past).toHaveLength(100);
    expect(undo(history).present).toBe(499);
  });

  it('前の状態を渡して始めると、そこへ戻れる', () => {
    expect(undo(createHistory('今', ['前'])).present).toBe('前');
  });
});
