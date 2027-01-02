/** 書き出しの欄から、この説明へ送るための目印 */
export const RINGTONE_GUIDE_ID = 'ringtone';

const MAKING = [
  {
    title: '音符を置く',
    text: '空いたマスを押すと音符が入ります。横が時間で、4マスが1拍です。縦が音の高さです。',
  },
  {
    title: '整える',
    text: '音符を押すと、下の欄で高さ・位置・長さ・音色を変えたり、消したりできます。間違えても「元に戻す」で戻せます。',
  },
  {
    title: '書き出す',
    text: '試聴して確かめたら、「書き出す」で着信音のファイルにします。上の「保存」は、続きを作るためのファイルです。',
  },
];

const SETTING = [
  {
    title: 'iPhone（iOS 26 以降）',
    text: '29秒以内の「iPhone 用」を書き出し、「ファイル」アプリで長押しします。「共有」から「着信音として使用」を選ぶと、着信音の一覧が開きます。見当たらないときは「その他」の中を探すか、MP3 で試してください。',
  },
  {
    title: 'それより前の iPhone',
    text: '40秒以内の「iPhone 用」をパソコンで書き出します。iPhone をつなぎ、Finder（Windows は iTunes）の iPhone の画面へドラッグします。その後、iPhone の「設定」→「サウンドと触覚」→「着信音」で選びます。',
  },
  {
    title: 'Android',
    text: '「Android 用」を書き出し、設定アプリの着信音の画面から選びます。画面の名前や手順は、機種によって違います。',
  },
];

export function Guide() {
  return (
    <section className="guide" aria-labelledby="guide-heading">
      <h2 id="guide-heading">使い方</h2>
      <ol className="guide-list numbered">
        {MAKING.map(({ title, text }) => (
          <li key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <h2 id={RINGTONE_GUIDE_ID}>着信音に設定する</h2>
      <ul className="guide-list">
        {SETTING.map(({ title, text }) => (
          <li key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
