/* 智慧指標互動圖的計算核心，不碰畫面。
 * scripts/check_pointers.mjs 會把這裡的結果拿去和真正的 rustc、go 比對。 */
globalThis.Pointers = (() => {
  'use strict';

  /* ---------- 該用哪一種？ ---------- */
  const LOCK = '.lock().expect("鎖沒有壞")';
  const KINDS = {
    plain: { label: 'T', make: 'vec![1, 2]', uses: [] },
    box: { label: 'Box<T>', make: 'Box::new(vec![1, 2])', uses: [] },
    rc: { label: 'Rc<T>', make: 'Rc::new(vec![1, 2])', share: 'Rc::clone(&data)', uses: ['use std::rc::Rc;'], type: 'Rc<Vec<i32>>' },
    refcell: {
      label: 'Rc<RefCell<T>>', make: 'Rc::new(RefCell::new(vec![1, 2]))', share: 'Rc::clone(&data)', read: '.borrow()', write: '.borrow_mut()',
      uses: ['use std::cell::RefCell;', 'use std::rc::Rc;'], type: 'Rc<RefCell<Vec<i32>>>',
    },
    arc: { label: 'Arc<T>', make: 'Arc::new(vec![1, 2])', share: 'Arc::clone(&data)', uses: ['use std::sync::Arc;'] },
    mutex: {
      label: 'Arc<Mutex<T>>', make: 'Arc::new(Mutex::new(vec![1, 2]))', share: 'Arc::clone(&data)', read: LOCK, write: LOCK,
      uses: ['use std::sync::{Arc, Mutex};'],
    },
  };
  const recommend = ({ share, change, thread }) =>
    !share ? 'plain' : thread ? (change ? 'mutex' : 'arc') : change ? 'refcell' : 'rc';

  function trying(kind, need) {
    const { make, share, read = '', write = '', uses, type } = KINDS[kind], { change, thread } = need;
    const direct = !share; // 沒有引用計數的型別，交給別人就是移動。
    const show = name => read ? `println!("{:?}", ${name}${read});` : `println!("{${name}:?}");`;
    const edit = name => `${name}${write}.push(3);`, mut = direct && change ? 'mut ' : '';
    const worker = need.share ? 'other' : 'data';
    const job = [...(change ? [edit(worker)] : []), ...(change && need.share ? [] : [show(worker)])];
    const body = [
      `let ${need.share ? '' : mut}data = ${make};`,
      ...(need.share ? [`let ${mut}other = ${share ?? 'data'};`] : []),
      ...(thread ? ['let worker = thread::spawn(move || {', ...job.map(line => `    ${line}`), '});', 'worker.join().expect("執行緒沒有 panic");'] : job),
      ...(need.share ? [show('data')] : []),
    ];
    const imports = [...uses, ...(thread ? ['use std::thread;'] : [])];
    const lines = [...imports, ...(imports.length ? [''] : []), 'fn main() {', ...body.map(line => `    ${line}`), '}'];
    const find = text => lines.findIndex(line => line.includes(text));
    const error = thread && (kind === 'rc' || kind === 'refcell')
      ? { line: find('thread::spawn('), code: 'E0277', message: `\`${type}\` cannot be sent between threads safely` }
      : change && (kind === 'rc' || kind === 'arc') ? { line: find('.push(3)'), code: 'E0596', message: `cannot borrow data in an \`${kind === 'rc' ? 'Rc' : 'Arc'}\` as mutable` }
        : direct && need.share ? { line: lines.length - 2, code: 'E0382', message: 'borrow of moved value: `data`' } : null;
    const value = change ? '[1, 2, 3]' : '[1, 2]';
    return { lines, error, best: recommend(need), out: error ? null : need.share && !change ? [value, value] : [value], program: `${lines.join('\n')}\n` };
  }

  /* ---------- 引用計數 ---------- */
  const NAMES = ['a', 'b', 'c', 'd', 'e'];
  const PLAYLIST = `use std::rc::Rc;

struct Playlist;

impl Drop for Playlist {
    fn drop(&mut self) {
        println!("釋放");
    }
}`;
  /** steps 是 'clone' 或要丟掉的名字。 */
  function counting(steps) {
    const owners = ['a'], lines = ['let a = Rc::new(Playlist);'], out = [];
    let made = 1, freed = false;
    const report = () => { if (owners.length) { lines.push(`println!("{}", Rc::strong_count(&${owners[0]}));`); out.push(String(owners.length)); } };
    report();
    for (const step of steps) {
      if (step === 'clone') {
        const name = NAMES[made++];
        lines.push(`let ${name} = Rc::clone(&${owners[0]});`);
        owners.push(name);
      } else {
        lines.push(`drop(${step});`);
        owners.splice(owners.indexOf(step), 1);
        if (!owners.length) { freed = true; out.push('釋放'); }
      }
      report();
    }
    return {
      owners, made, freed, lines, full: made === NAMES.length, count: owners.length,
      out: freed ? out : [...out, '釋放'],
      program: `${PLAYLIST}\n\nfn main() {\n${lines.map(line => `    ${line}`).join('\n')}\n}\n`,
    };
  }

  /* ---------- RefCell：執行時才檢查 ---------- */
  function borrowing(first, second, released) {
    const call = kind => kind === 'write' ? 'borrow_mut()' : 'borrow()', clash = !released && (first === 'write' || second === 'write');
    const lines = ['let data = RefCell::new(1);', `let first = data.${call(first)};`, ...(released ? ['println!("{first}");', 'drop(first);'] : []),
      `let second = data.${call(second)};`, released ? 'println!("{second}");' : 'println!("{first} {second}");'];
    return {
      lines, at: clash ? lines.findIndex(line => line.startsWith('let second')) : null,
      panic: clash ? `RefCell already ${second === 'write' ? '' : 'mutably '}borrowed` : null,
      out: clash ? [] : released ? ['1', '1'] : ['1 1'],
      program: `use std::cell::RefCell;\n\nfn main() {\n${lines.map(line => `    ${line}`).join('\n')}\n}\n`,
    };
  }

  /* ---------- Box：裝得下自己的型別 ---------- */
  const FOLDERS = {
    direct: { field: 'child: Option<Folder>', error: { line: 0, code: 'E0072', message: 'recursive type `Folder` has infinite size' } },
    reference: { field: 'child: Option<&Folder>', error: { line: 2, code: 'E0106', message: 'missing lifetime specifier' } },
    box: { field: 'child: Option<Box<Folder>>', size: 32, extra: 8 },
    list: { field: 'children: Vec<Folder>', size: 48, extra: 24 },
  };
  function folding(kind) {
    const { field, error = null, size, extra } = FOLDERS[kind];
    const lines = ['struct Folder {', '    name: String,', `    ${field},`, '}', '', 'fn main() {', '    println!("{} bytes", size_of::<Folder>());', '}'];
    return { lines, error, size, extra, out: error ? null : [`${size} bytes`], program: `${lines.join('\n')}\n` };
  }

  return { KINDS, recommend, trying, NAMES, counting, borrowing, FOLDERS, folding };
})();
