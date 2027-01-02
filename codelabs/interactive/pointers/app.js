/* 智慧指標互動圖的畫面邏輯。所有結果都由 model.js 計算。 */
{
  'use strict';
  const P = globalThis.Pointers, { $, on, escape, code, choose, source, verdict, embed } = globalThis.UI;

  /* ---------- 首屏：三個問題 ---------- */
  const need = { share: true, change: true, thread: false };
  const REASON = {
    plain: '一個擁有者就夠了，不需要智慧指標。要給別人看，借用 <code>&amp;</code> 就好；要交給執行緒，整個搬過去。',
    rc: '<code>Rc</code> 替你數擁有者，最後一個離開時釋放。大家都只能看。',
    refcell: '<code>Rc</code> 負責共同擁有，<code>RefCell</code> 負責讓你能改，並在執行時確認沒有衝突。',
    arc: '<code>Arc</code> 就是能跨執行緒的 <code>Rc</code>。大家都只讀，所以不用上鎖。',
    mutex: '<code>Arc</code> 負責共同擁有，<code>Mutex</code> 負責一次只讓一個執行緒碰資料。',
  };
  function heroDraw() {
    const kind = P.recommend(need), { share, change, thread } = need, people = share ? [70, 220, 370] : [220];
    $('hero').innerHTML = `<text class="m" x="280" y="52" font-size="${kind === 'refcell' || kind === 'mutex' ? 38 : 46}" font-weight="700" text-anchor="middle" style="fill:#ffc21a">${escape(P.KINDS[kind].label)}</text>
      ${people.map((x, i) => `${thread ? `<rect x="${x - 12}" y="86" width="144" height="92" rx="8" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="8 7"/><text x="${x + 60}" y="108" font-size="15" text-anchor="middle">執行緒 ${i + 1}</text>` : ''}
        <rect x="${x}" y="118" width="120" height="48" rx="6" fill="#1622b0" stroke="#fff" stroke-width="3"/><text x="${x + 60}" y="149" font-size="18" text-anchor="middle">${share ? `擁有者 ${i + 1}` : '擁有者'}</text>
        <path d="M${x + 60} ${thread ? 184 : 172}L${share ? 200 + i * 80 : 280} 242" stroke="#fff" stroke-width="4" marker-end="url(#tip)"/>`).join('')}
      <rect x="130" y="250" width="300" height="80" rx="8" fill="#ffc21a" stroke="#14110f" stroke-width="3"/><text x="280" y="298" font-size="23" text-anchor="middle" font-weight="700" style="fill:#14110f">${change ? '資料，可以修改' : '資料，只能看'}</text>
      ${kind === 'mutex' ? `<g transform="translate(396 232)"><rect x="0" y="16" width="44" height="34" rx="5" fill="#14110f" stroke="#fff" stroke-width="3"/><path d="M9 16v-8a13 13 0 0 1 26 0v8" fill="none" stroke="#fff" stroke-width="5"/></g>` : ''}`;
    $('hero-say').innerHTML = REASON[kind];
  }
  for (const [key, labels] of [['share', ['一個', '好幾個']], ['change', ['只讀', '要修改']], ['thread', ['不會', '會']]]) {
    choose(`hero-${key}`, [[false, labels[0]], [true, labels[1]]], need[key], value => { need[key] = value; heroDraw(); });
  }
  heroDraw();

  /* ---------- 選錯會怎樣 ---------- */
  const test = { kind: 'rc', need: { share: true, change: true, thread: false } };
  const COST = { box: '多配置一次記憶體', rc: '多了計數', refcell: '多了計數和執行時的檢查', arc: '多了跨執行緒的計數', mutex: '每次都要上鎖' };
  function tryDraw() {
    const { kind } = test, result = P.trying(kind, test.need), { error, best, lines } = result, good = escape(P.KINDS[best].label);
    source('try-code', lines, error ? { [error.line]: 'wrong' } : {});
    verdict('try-verdict', result, error ? {} : { title: kind === best ? '剛好' : '可以，但用不到這麼多' });
    $('try-say').innerHTML = error?.code === 'E0382' ? `${code(P.KINDS[kind].label)} 只有一個擁有者。交給 <code>other</code> 之後，<code>data</code> 就空了。要兩邊都留著，改用 <code>${good}</code>。`
      : error?.code === 'E0596' ? `${code(P.KINDS[kind].label)} 可以有很多擁有者，所以<b>只給看，不給改</b>，不然別人看到一半就被改掉了。${best === 'plain' ? '這裡其實只有一個擁有者，直接用 <code>T</code> 就能改。' : `要能修改，改用 <code>${good}</code>。`}`
        : error ? `<code>Rc</code> 的計數沒有考慮多執行緒：兩邊同時加減，就可能算錯。編譯器直接不讓你送過去。改用 <code>${good}</code>。在 Go 裡，這種錯要靠 <code>go test -race</code> 才找得到。`
          : kind === best ? REASON[kind] : `編譯得過，結果也對，只是${COST[kind]}。這個需求用 <code>${good}</code> 就夠了。`;
  }
  $('try-need').innerHTML = [['share', '兩個地方都要擁有'], ['change', '要修改'], ['thread', '在另一個執行緒使用']].map(([key, label]) =>
    `<label class="check" for="need-${key}" style="font-family:inherit"><input type="checkbox" id="need-${key}" data-key="${key}" ${test.need[key] ? 'checked' : ''}>${label}</label>`).join('');
  on('try-need', 'change', event => { test.need[event.target.dataset.key] = event.target.checked; tryDraw(); });
  choose('try-kind', Object.entries(P.KINDS).map(([key, { label }]) => [key, label]), test.kind, kind => { test.kind = kind; tryDraw(); });
  tryDraw();

  /* ---------- 計數 ---------- */
  let steps = ['clone'];
  function countDraw() {
    const result = P.counting(steps), { owners, made, freed, full, count, lines } = result;
    $('count-owners').innerHTML = P.NAMES.slice(0, made).map(name => owners.includes(name)
      ? `<div><b>${name}</b><button data-name="${name}" aria-label="丟掉 ${name}">丟掉</button></div>` : `<div class="gone"><b>${name}</b><span>離開了</span></div>`).join('');
    $('count-data').innerHTML = freed ? '<div class="data gone">計數歸零，已經釋放</div>' : `<div class="data"><span>Playlist，只有一份</span><span>計數 <b>${count}</b></span></div>`;
    $('count-clone').disabled = freed || full;
    source('count-code', lines, { [lines.length - 1]: 'now' });
    verdict('count-verdict', result);
    $('count-say').innerHTML = freed ? '最後一個擁有者離開的<b>當下</b>就釋放。Go 也會回收，但時間由 GC 決定。'
      : count === 1 ? '只剩一個擁有者。再丟掉它，資料就會釋放。沒有手動丟掉的話，<code>main</code> 結束時也會自動釋放。'
        : '<code>Rc::clone</code> 只是把計數加 1，<b>不會複製資料</b>。要小心兩個 <code>Rc</code> 互相指著對方：計數永遠不會歸零，記憶體就漏掉了。這時其中一邊要改用 <code>Weak</code>。';
  }
  on('count-clone', 'click', () => { steps.push('clone'); countDraw(); });
  on('count-reset', 'click', () => { steps = []; countDraw(); });
  on('count-owners', 'click', event => { const button = event.target.closest('button'); if (button) { steps.push(button.dataset.name); countDraw(); } });
  countDraw();

  /* ---------- RefCell ---------- */
  const cell = { first: 'write', second: 'read', released: false };
  function cellDraw() {
    const { first, second, released } = cell, result = P.borrowing(first, second, released), { panic, at, lines } = result;
    source('cell-code', lines, panic ? { [at]: 'wrong' } : {});
    verdict('cell-verdict', result, panic ? { title: '編譯通過，執行時 panic', bad: true, note: code(panic) } : { title: '執行成功' });
    $('cell-say').innerHTML = panic ? '換成 <code>&amp;</code> 和 <code>&amp;mut</code> 來寫，同樣的衝突在<b>編譯時</b>就會被擋下。用了 <code>RefCell</code>，就要等程式跑到這一行才知道。所以能用一般借用解決，就先不要用它。'
      : released ? '第一個先歸還了，就不會衝突。實務上，讓借用<b>只活在一行裡</b>最安全，例如 <code>data.borrow_mut().push(3)</code>。'
        : '兩個都只是讀，可以同時存在，和兩個 <code>&amp;</code> 一樣。';
  }
  const WAYS = order => [['read', `${order} borrow() 讀`], ['write', `${order} borrow_mut() 寫`]];
  choose('cell-first', WAYS('先'), cell.first, first => { cell.first = first; cellDraw(); });
  choose('cell-second', WAYS('再'), cell.second, second => { cell.second = second; cellDraw(); });
  choose('cell-released', [[false, '第一個還沒歸還'], [true, '先 drop(first) 歸還']], cell.released, released => { cell.released = released; cellDraw(); });
  cellDraw();

  /* ---------- Box ---------- */
  function boxDraw(kind) {
    const result = P.folding(kind), { error, lines, size, extra } = result;
    source('box-code', lines, error ? { [error.line]: 'wrong' } : {});
    verdict('box-verdict', result);
    const name = (x, y) => `<rect x="${x}" y="${y}" width="120" height="40" fill="var(--grey)" stroke="var(--ink)" stroke-width="2"/><text class="m" x="${x + 60}" y="${y + 26}" font-size="15" text-anchor="middle">name 24</text>`;
    const pointer = (x, y) => `<rect x="${x}" y="${y}" width="120" height="40" fill="var(--key)" stroke="var(--ink)" stroke-width="2"/><text class="m" x="${x + 60}" y="${y + 26}" font-size="15" text-anchor="middle" style="fill:#14110f">${{ box: '指標 8', list: 'Vec 24', reference: '參考 8' }[kind]}</text>`;
    const folder = (x, y, label) => `<rect x="${x}" y="${y}" width="144" height="122" rx="6" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.5"/><text class="m" x="${x + 12}" y="${y + 22}" font-size="15">${label}</text>${name(x + 12, y + 30)}${pointer(x + 12, y + 74)}`;
    $('box-map').innerHTML = kind === 'direct'
      ? `${Array.from({ length: 6 }, (_, i) => `<rect x="${6 + i * 34}" y="${6 + i * 19}" width="${446 - i * 68}" height="${236 - i * 38}" rx="6" fill="${i % 2 ? 'var(--grey)' : 'var(--bg)'}" stroke="var(--ink)" stroke-width="2.5"/>${i < 5 ? `<text class="m" x="${16 + i * 34}" y="${21 + i * 19}" font-size="13">Folder</text>` : ''}`).join('')}<text x="229" y="134" font-size="30" text-anchor="middle" font-weight="700" style="fill:var(--red)">…</text>`
      : error ? `${folder(8, 60, 'Folder')}<path d="M146 154H262" stroke="var(--red)" stroke-width="4" marker-end="url(#tip)"/><text x="330" y="162" font-size="24" text-anchor="middle" font-weight="700" style="fill:var(--red)">誰擁有它？</text>`
        : `${folder(8, 60, 'Folder')}<path d="M146 154C200 154 190 ${extra === 24 ? 64 : 100} 262 ${extra === 24 ? 64 : 120}" fill="none" stroke="var(--blue)" stroke-width="4" marker-end="url(#tip)"/>${extra === 24
          ? [14, 92, 170].map((y, i) => `<rect x="272" y="${y}" width="150" height="62" rx="6" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.5"/><text class="m" x="347" y="${y + 37}" font-size="16" text-anchor="middle">Folder ${i + 1}</text>`).join('') : folder(272, 60, 'Folder')}`;
    $('box-say').innerHTML = {
      direct: '要知道 <code>Folder</code> 多大，得先知道裡面的 <code>Folder</code> 多大，永遠算不完。<b>Go 也不准</b>，會說 invalid recursive type。Go 的解法是改成 <code>*Folder</code>。',
      reference: '參考只是借用，要說明借自誰。但子資料夾應該歸上層資料夾擁有，不該是借來的。',
      box: `<code>Box</code> 是一個擁有資料的指標，固定 8 bytes，所以整個 <code>Folder</code> 是 ${size} bytes。上層資料夾釋放時，裡面的也會跟著釋放。對應 Go 的 <code>*Folder</code>。`,
      list: `<code>Vec</code> 本身就把內容放在別的地方，大小固定是 24 bytes，所以不需要 <code>Box</code>。有很多個子資料夾時，這才是最自然的寫法。`,
    }[kind];
  }
  choose('box-kind', [['direct', 'Option<Folder>'], ['reference', 'Option<&Folder>'], ['box', 'Option<Box<Folder>>'], ['list', 'Vec<Folder>']], 'direct', boxDraw);
  boxDraw('direct');

  embed();
}
