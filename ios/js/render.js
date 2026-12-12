// ── 工具 ──────────────────────────────────────────────────────────────────

function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function parseDate(s) {
  if (!s) return null;
  const p = s.trim().split(" ");
  const [m, d] = p[0].split("/").map(Number);
  if (!m || !d) return null;
  const now = new Date();
  const dt = new Date(now.getFullYear(), m - 1, d);
  if (p[1]) { const [h, mn] = p[1].split(":").map(Number); dt.setHours(isNaN(h)?23:h, isNaN(mn)?59:mn, 0, 0); }
  else dt.setHours(23, 59, 0, 0);

  // 日期只存了「月/日」，没有年份。按当年解析的话，
  // 10 月填一条 01/07，会被算成今年 1 月 —— 逾期 268 天。
  // 落在半年以前的，一律当成明年。
  if (dt - now < -182 * 86400000) dt.setFullYear(dt.getFullYear() + 1);
  return dt;
}

function sortByDate(a) {
  return [...a].sort((x, y) => {
    const dx = parseDate(x.date), dy = parseDate(y.date);
    if (!dx && !dy) return 0; if (!dx) return 1; if (!dy) return -1; return dx - dy;
  });
}

// 提醒事项的写法：今天 / 明天 / 周几 / 月日，逾期标红
function dueLabel(t) {
  const dt = dueOf(t);
  if (!dt) return null;
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((dt - midnight) / 86400000);
  const hm = (t.allDay === false || !(dt.getHours() === 23 && dt.getMinutes() === 59))
    ? ` ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}` : '';

  // 不写周几 —— 「周三」要在脑子里换算成日期，直接给日期更省事。
  // 只有今天/明天/后天这三个是真的比日期好懂。
  const md = `${dt.getMonth()+1}月${dt.getDate()}日`;
  if (days < 0)   return {text: `${md}${hm}`, over: true};
  if (days === 0) return {text: `今天${hm}`, over: dt < now};
  if (days === 1) return {text: `明天${hm}`, over: false};
  if (days === 2) return {text: `后天${hm}`, over: false};
  return {text: `${md}${hm}`, over: false};
}

// 一条任务的截止时刻：优先用 due_at，没有就退回解析老字符串。
//
// due_at 里装的是「墙上时钟」——「12 月 20 号 23:59」这几个数字本身，
// 统一记在 UTC 那一格里，它不代表某个真实瞬间。
// 原来是按本地时间换算成 UTC 存的，于是换一台时区不同的设备
// （手机还在北京时间、电脑在首尔）读出来整体差一小时，
// 本该藏起来的 23:59 变成 00:59 露了出来。
// 现在读的时候取 UTC 的那几个数字在本地重建，去哪儿都是同一个日子。
function dueOf(t) {
  if (t.dueAt) {
    const u = new Date(t.dueAt);
    if (!isNaN(u)) {
      return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(),
                      u.getUTCHours(), u.getUTCMinutes(), 0, 0);
    }
  }
  return parseDate(t.date);
}

function catOf(id) { return CATS.find(c => c.id === id); }
function openOf(catId) { return tasks.filter(t => bucketOf(t) === catId && !t.done); }
function archived() {
  return tasks.filter(t => t.done && !isFolder(t) && !catOf(bucketOf(t))?.grey);
}

// 文件夹模式下，进已完成的是子任务本身，不是那个壳
function archivedSubs() {
  const out = [];
  tasks.filter(isFolder).forEach(t => {
    subsOf(t.id).filter(k => k.done).forEach(k => out.push({sub: k, parent: t}));
  });
  return out.sort((a, b) => (b.sub.doneAt || '').localeCompare(a.sub.doneAt || ''));
}

const ICONS = {
  repeat:'<path d="M4.6 10.4a5 5 0 0 1 5-5h9M15.2 2.4l3.4 3L15.2 8.4"/><path d="M19.4 13.6a5 5 0 0 1-5 5h-9M8.8 21.6l-3.4-3 3.4-3"/>',
  flame :'<path d="M12 2.8c3.4 3.6 6.4 6.4 6.4 10.4a6.4 6.4 0 1 1-12.8 0c0-4 3-6.8 6.4-10.4Z"/>',
  flag  :'<path d="M5.6 21V3.6M5.6 4.4h12.2l-2.4 4 2.4 4H5.6"/>',
  tray  :'<path d="M3.4 14.4h4.2l1.4 2.4h6l1.4-2.4h4.2"/><path d="M6.6 4.4h10.8l3.2 10v3.6a2.4 2.4 0 0 1-2.4 2.4H5.8a2.4 2.4 0 0 1-2.4-2.4v-3.6Z"/>',
  eye   :'<path d="M2.4 12s3.8-6.4 9.6-6.4S21.6 12 21.6 12 17.8 18.4 12 18.4 2.4 12 2.4 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  check :'<circle cx="12" cy="12" r="9"/><path d="M8.2 12.3l2.7 2.7 5-5.4"/>',
  info  :'<circle cx="12" cy="12" r="9.2"/><path d="M12 10.8v5.6"/><circle cx="12" cy="7.9" r=".9" class="fill"/>',
  tickOk:'<path d="M4.8 12.6 9.6 17.2 19 7.2"/>',
  chev  :'<path d="M9.2 5.6 15.6 12l-6.4 6.4"/>',
  pencil:'<path d="M4.6 19.4h4L19.8 8.2l-4-4L4.6 15.4v4Z"/>',
  trash :'<path d="M4.6 7h14.8M9.6 7V4.6h4.8V7M6.6 7l1 12.4h8.8L17.4 7"/>',
};

// ── 渲染 ──────────────────────────────────────────────────────────────────

function render() {
  renderTiles();
  renderList();
  attachSwipe();
  if (typeof saveCache === 'function') saveCache();   // 每次改完都留一份给下次开屏
}

function renderTiles() {
  const html = CATS.map(c => {
    const n = openOf(c.id).length;
    const on = !showingArchive && activeCat === c.id;
    return `<button class="tile${on?' on':''}" style="--tile-tint:var(--${c.tint})"
        onclick="openCat('${c.id}')" ${on?'aria-current="true"':''}>
        <span class="tile-top">
          <span class="tile-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[c.icon]}</svg></span>
          <span class="tile-count">${n}</span>
        </span>
        <span class="tile-name">${esc(c.label)}</span>
      </button>`;
  }).join('');

  const an = archived().length;
  const onArch = showingArchive;
  document.getElementById('tiles').innerHTML = html +
    `<button class="tile${onArch?' on':''}" style="--tile-tint:var(--gray)"
      onclick="openArchive()" ${onArch?'aria-current="true"':''}>
      <span class="tile-top">
        <span class="tile-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.check}</svg></span>
        <span class="tile-count">${an}</span>
      </span>
      <span class="tile-name">已完成</span>
    </button>`;
}

function renderList() {
  const head = document.getElementById('list-head');
  const box = document.getElementById('entries');

  if (showingArchive) {
    const list = archived();
    const subs = archivedSubs();
    const n = list.length + subs.length;
    head.innerHTML = `<b>已完成</b><span>${n} 项</span>`
      + (n ? `<button class="head-btn" onclick="clearArchive()">清空</button>` : '');
    box.innerHTML = list.map(t => itemHtml(t, catOf(bucketOf(t)), true, true)).join('')
      + subs.map(({sub, parent}) => `
        <div class="item done" style="--item-tint:var(--${catOf(bucketOf(parent))?.tint || 'gray'})">
          <div class="item-head">
          <div class="item-in">
            <button class="tick" onclick="restoreSub(${parent.id},${sub.id})"
              aria-label="放回：${esc(sub.text)}">
              <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.tickOk}</svg>
            </button>
            <span class="item-body">
              <span class="item-title">${esc(sub.text)}</span>
              <span class="item-sub"><span>${esc(parent.text)}</span></span>
            </span>
          </div>
          </div>
        </div>`).join('');
    if (!list.length && !subs.length) box.innerHTML = emptyHtml('check', '没有已完成的提醒',
      '划掉的短期、长期、无期限会收到这里。日常和偶尔关注每天重置。');
    return;
  }

  const cat = catOf(activeCat);
  if (!cat) return;
  const all = tasks.filter(t => bucketOf(t) === activeCat);
  const open = all.filter(t => !t.done);
  const done = cat.grey ? all.filter(t => t.done) : [];
  const list = cat.hasDate ? sortByDate(open) : open;

  head.innerHTML = `<b>${esc(cat.label)}</b><span>${open.length} 项未完成</span>`;

  if (!list.length && !done.length) {
    box.innerHTML = emptyHtml(cat.icon, '没有提醒', '点下方「新建」添加一项。');
    return;
  }
  box.innerHTML = list.map(t => itemHtml(t, cat, false, false)).join('')
                + done.map(t => itemHtml(t, cat, true, false)).join('');
}

function itemHtml(t, cat, isDone, isArchive) {
  const tint = cat ? cat.tint : 'gray';
  const due = cat?.hasDate ? dueLabel(t) : null;
  const prio = priorityOf(t.importance);

  const kids = subsOf(t.id);
  const isOpen = expanded.has(t.id);
  const folder = kids.length > 0 && isFolder(t);

  const subBits = [];
  if (due) subBits.push(`<span class="${due.over && !isDone ? 'past' : ''}">${due.text}</span>`);
  if (kids.length) subBits.push(`<span>${subDone(t.id)}/${kids.length}</span>`);
  if (folder) subBits.push(`<span class="tag-folder">文件夹</span>`);
  if (t.unsynced) subBits.push(`<span class="tag-folder unsync">未同步</span>`);
  if (isArchive && cat) subBits.push(`<span>${esc(cat.label)}</span>`);
  const sub = subBits.length ? `<span class="item-sub">${subBits.join('')}</span>` : '';

  // 有子任务才给箭头。折叠是默认态，点一下展开。
  const disc = kids.length
    ? `<button class="disc${isOpen?' open':''}" onclick="toggleExpand(${t.id})"
         aria-label="${isOpen?'收起':'展开'}子任务" aria-expanded="${isOpen}">
         <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.chev}</svg>
       </button>`
    : '';

  const kidRows = (kids.length && isOpen) ? kids.map(k => `
    <div class="sub${k.done?' done':''}">
      <button class="tick tick--sm" onclick="toggleSub(${t.id},${k.id})"
        aria-label="${k.done?'取消完成':'完成'}：${esc(k.text)}">
        <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.tickOk}</svg>
      </button>
      <span class="sub-text">${esc(k.text)}</span>
    </div>`).join('') : '';

  return `<div class="item${isDone?' done':''}" id="item-${t.id}" data-prio="${prio.v}" style="--item-tint:var(--${tint})">
    <div class="item-head">
    <div class="item-acts">
      <button class="act act-edit" onclick="openEditSheet(${t.id})" aria-label="详细信息">
        <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.pencil}</svg>
      </button>
      <button class="act act-del" onclick="deleteTask(${t.id})" aria-label="删除">
        <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.trash}</svg>
      </button>
    </div>
    <div class="item-in" data-id="${t.id}">
      ${folder
        ? `<span class="tick tick--lamp${folderLit(t)?' lit':''}" role="img"
             aria-label="文件夹，${subDone(t.id)} / ${kids.length} 已完成">
             <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.tickOk}</svg>
           </span>`
        : `<button class="tick" onclick="toggleDone(${t.id})"
             aria-label="${isDone?'标记为未完成':'标记为已完成'}：${esc(t.text)}${prio.v ? '，' + prio.label : ''}">
             <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.tickOk}</svg>
           </button>`}
      <span class="item-body">
        <span class="item-title">${esc(t.text)}</span>
        ${sub}
      </span>
      ${disc}
      <button class="item-info" onclick="openEditSheet(${t.id})" aria-label="详细信息：${esc(t.text)}">
        <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.info}</svg>
      </button>
    </div>
    </div>
    ${kidRows}
  </div>`;
}

function emptyHtml(icon, title, note) {
  return `<div class="empty">
    <div class="empty-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon] || ICONS.tray}</svg></div>
    <b>${esc(title)}</b><span>${esc(note)}</span>
  </div>`;
}

// ── 切换列表 ──────────────────────────────────────────────────────────────

function openCat(id) {
  activeCat = id; showingArchive = false;
  localStorage.setItem('ddl-cat', id);
  render();
  document.getElementById('scroll').scrollTo({top: 0, behavior: 'smooth'});
}

function openArchive() {
  showingArchive = true;
  render();
  document.getElementById('scroll').scrollTo({top: 0, behavior: 'smooth'});
}
