/** 画面が描かれるまで待つ。重い計算の前に挟み、「準備中」などの表示を先に出す */
export const nextPaint = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => window.setTimeout(resolve));
  });
