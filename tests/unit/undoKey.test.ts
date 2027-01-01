import { expect, it } from 'vitest';
import { undoKeyOf } from '../../src/undoKey';

const press = (key: string, ...held: ('ctrl' | 'meta' | 'alt' | 'shift')[]) =>
  undoKeyOf({
    key,
    ctrlKey: held.includes('ctrl'),
    metaKey: held.includes('meta'),
    altKey: held.includes('alt'),
    shiftKey: held.includes('shift'),
  });

it('「元に戻す」と「やり直す」のキーを見分ける', () => {
  expect(press('z', 'ctrl')).toBe('undo');
  expect(press('z', 'meta')).toBe('undo');
  // Shift や Caps Lock と一緒に押すと、大文字で届く
  expect(press('Z', 'ctrl')).toBe('undo');
  expect(press('Z', 'ctrl', 'shift')).toBe('redo');
  expect(press('y', 'ctrl')).toBe('redo');
});

it('ほかのキーには反応しない', () => {
  expect(press('z')).toBeNull();
  expect(press('z', 'ctrl', 'alt')).toBeNull();
  expect(press('x', 'ctrl')).toBeNull();
});
