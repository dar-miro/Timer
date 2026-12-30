const T = window.__TAURI__, { invoke } = T.core, win = T.window.getCurrentWindow();
const $ = s => document.querySelector(s), pad = n => String(n).padStart(2, '0');
const NAMES = { session: 'Сесія', short: 'Коротка перерва', long: 'Довга перерва' };
const SLIDERS = [['session','Сесія, хв',5,90],['short','Коротка перерва, хв',1,30],['long','Довга перерва, хв',5,60],['every','Сесій до довгої перерви',1,8],['remind','Нагадування про мінус, хв',5,120]];
let cfg = { session:25, short:5, long:15, every:4, remind:30, fade:true, notify:true, sound:true, repeat:false, pin:false, autoNext:true };
let st = { phase:'session', ms:0, plan:1500000, running:false, done:0, date:null, time:null, task:'' };
let db, records = [], range = 'day', anchor = new Date(), saved = 0, beeped = 0, audio;

const run = (query, values = []) => invoke('plugin:sql|execute', { db, query, values });
const sel = (query, values = []) => invoke('plugin:sql|select', { db, query, values });
const put = (k, v) => run('INSERT OR REPLACE INTO kv VALUES($1,$2)', [k, JSON.stringify(v)]);
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const hms = d => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const clock = s => `${pad(Math.floor(s/60))}:${pad(s%60)}`;
const dur = s => s >= 3600 ? `${Math.floor(s/3600)} год ${Math.floor(s%3600/60)} хв` : `${Math.floor(s/60)} хв ${s%60} с`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

function beep() {
  audio ||= new AudioContext(); audio.resume();
  [0, .25, .5].forEach(t => { const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + t;
    o.frequency.value = 880; g.gain.setValueAtTime(.25, at); g.gain.exponentialRampToValueAtTime(.001, at + .2);
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + .2); });
}
const notify = body => { if (cfg.notify) new Notification('Timer', { body }); };

function draw() {
  const left = st.plan - st.ms, over = left <= 0;
  const s = over ? Math.floor(-left/1000) : Math.ceil(left/1000);
  $('#time').textContent = (over && s ? '−' : '') + clock(s);
  $('#time').classList.toggle('over', over);
  $('#ring').style.setProperty('--p', over ? '100%' : left/st.plan*100 + '%');
  $('#ring').style.setProperty('--c', over ? 'var(--over)' : 'var(--green)');
  $('#phase').textContent = NAMES[st.phase];
  $('#play').textContent = st.running ? '⏸' : '▶';
  $('#today').textContent = dur(total(records.filter(r => r.type === 'session' && r.date === ymd(new Date()))));
  $('#cyc').textContent = `${st.done} / ${cfg.every}`;
  $('#dots').innerHTML = Array.from({ length:cfg.every }, (_,i) => `<i class="${i < st.done ? 'on' : ''}"></i>`).join('');
  document.body.classList.toggle('faded', cfg.fade && st.running && !over);
}
function advance(dt) {
  const before = st.ms - st.plan; st.ms += dt; const after = st.ms - st.plan;
  if (before < 0 && after >= 0) { if (cfg.sound) beep(); beeped = 0; notify(`${NAMES[st.phase]}: час вийшов`); }
  if (after >= 0 && cfg.repeat && cfg.sound && (beeped += dt) >= 30000) { beep(); beeped = 0; }
  const step = cfg.remind * 60000;
  if (after > 0 && Math.floor(after/step) > Math.floor(Math.max(before,0)/step)) notify('Таймер досі йде в мінус');
}
function begin() { if (!st.date) { const d = new Date(); st.date = ymd(d); st.time = hms(d); } }
function toggle() {
  st.running = !st.running;
  if (st.running) { begin(); audio ||= new AudioContext(); audio.resume(); if (!st.ms) st.plan = cfg[st.phase] * 60000; }
  draw(); put('state', st);
}
async function skip() {
  const sec = Math.floor(st.ms/1000), old = { ...st };
  if (old.phase === 'session') st.done++;
  st.phase = old.phase !== 'session' ? 'session' : st.done >= cfg.every ? 'long' : 'short';
  if (st.phase === 'long') st.done = 0;
  Object.assign(st, { ms:0, plan:cfg[st.phase]*60000, running:cfg.autoNext, date:null }); if (st.running) begin(); draw();
  if (sec > 0) await save({ id:crypto.randomUUID(), type:old.phase, date:old.date, start_time:old.time, duration_sec:sec, overtime_sec:Math.max(0, sec - old.plan/1000), task:old.task, source:'timer' });
  put('state', st);
}
const COLS = ['id','type','date','start_time','duration_sec','overtime_sec','task','source'];
async function save(r) {
  await run(`INSERT OR REPLACE INTO records(${COLS}) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, COLS.map(c => r[c]));
  await load();
}
async function load() { records = await sel('SELECT * FROM records ORDER BY date,start_time'); draw(); if (!$('#panel').hidden && $('#view').dataset.v === 'stats') stats(); }

const total = rs => rs.reduce((a, r) => a + r.duration_sec, 0);
function topTasks(rs) {
  const m = {}; rs.forEach(r => r.task && (m[r.task] = (m[r.task]||0) + r.duration_sec));
  const t = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return `<div class="card half"><small>Найбільше ви працювали над…</small>` + (t.map(([n,s]) => `<div class="task"><span>${esc(n)}</span><b>${dur(s)}</b><u><i style="width:${s/t[0][1]*100}%"></i></u></div>`).join('') || '<p>Ще немає задач</p>') + '</div>';
}
function stats() {
  const y = anchor.getFullYear(), m = anchor.getMonth(), d = anchor.getDate();
  const mon = d - (anchor.getDay()+6)%7;
  const [from, to] = { day:[new Date(y,m,d), new Date(y,m,d)], week:[new Date(y,m,mon), new Date(y,m,mon+6)], month:[new Date(y,m,1), new Date(y,m+1,0)], year:[new Date(y,0,1), new Date(y,11,31)] }[range];
  const rs = records.filter(r => r.type === 'session' && r.date >= ymd(from) && r.date <= ymd(to));
  const days = []; for (const x = new Date(from); x <= to; x.setDate(x.getDate()+1)) days.push({ key:ymd(x), wd:(x.getDay()+6)%7, sum:total(rs.filter(r => r.date === ymd(x))) });
  let body = '';
  const WD = ['Пн','Вт','Ср','Чт','Пт','Сб','Нд'];
  const short = sec => sec >= 3600 ? `${Math.floor(sec/3600)} год ${Math.floor(sec%3600/60)} хв` : sec >= 60 ? `${Math.floor(sec/60)} хв` : sec ? `${sec} с` : '';
  const alpha = sec => sec ? Math.min(1, .2 + sec/14400*.8) : 0;
  const fill = sec => sec ? `background:rgb(96 130 20/${alpha(sec)});` : '';
  if (range === 'week') { const max = Math.max(1, ...days.map(x => x.sum));
    body = '<div class="bars">' + days.map((x,i) => `<div title="${x.key}: ${dur(x.sum)}"><span>${short(x.sum)}</span><u><i style="height:${x.sum/max*100}%"></i></u>${WD[i]}</div>`).join('') + '</div>';
  } else if (range === 'month') {
    body = `<b class="title">${anchor.toLocaleDateString('uk', { month:'long', year:'numeric' })}</b><div class="cal">` + WD.map(w => `<small>${w}</small>`).join('') +
      days.map((x,i) => `<div title="${x.key}: ${dur(x.sum)}" class="${alpha(x.sum) > .55 ? 'dark' : ''}" style="${fill(x.sum)}${i ? '' : `grid-column-start:${x.wd+1}`}"><b>${i+1}</b><em>${short(x.sum)}</em></div>`).join('') + '</div>';
  } else if (range === 'year') {
    const off = days[0].wd, col = i => Math.floor((i+off)/7) + 2;
    body = '<div class="heat">' + [0,1,2,3,4,5,6].map(i => `<span style="grid-area:${i+2}/1">${WD[i]}</span>`).join('') +
      days.map((x,i) => (x.key.endsWith('-01') ? `<span style="grid-area:1/${col(i)}">${new Date(x.key+'T12:00').toLocaleDateString('uk', { month:'short' }).replace('.','')}</span>` : '') +
      `<i title="${x.key}: ${dur(x.sum)}" style="${fill(x.sum)}grid-area:${x.wd+2}/${col(i)}"></i>`).join('') + '</div>';
  }
  const list = range === 'day' ? rs.map(r => `<div class="row"><span>${r.start_time.slice(0,5)} · ${esc(r.task) || 'Без назви'}<br><small>${dur(r.duration_sec)}</small></span><span><button data-edit="${esc(r.id)}" title="Редагувати">✎</button> <button data-del="${esc(r.id)}">Видалити</button></span></div>`).join('') || '<p>Записів немає. Запустіть таймер або додайте запис нижче.</p>' : '';
  const best = Math.max(0, ...days.map(x => x.sum));
  const stat = (cls, label, value) => `<div class="card ${cls}"><small>${label}</small><div class="big">${value}</div></div>`;
  $('#view').innerHTML = `<div class="bento"><div class="wide bar"><nav>${Object.entries({day:'День',week:'Тиждень',month:'Місяць',year:'Рік'}).map(([k,v]) => `<button data-range="${k}" class="${k===range?'on':''}">${v}</button>`).join('')}</nav><input type="date" id="anchor" value="${ymd(anchor)}"></div>
  ${stat('dark', 'Фокус за період', dur(total(rs)))}${stat('lime', 'Сесій', rs.length)}${stat('', 'Середня сесія', dur(Math.round(total(rs)/(rs.length||1))))}${stat('', range === 'day' ? 'Найдовша сесія' : 'Найкращий день', dur(range === 'day' ? Math.max(0, ...rs.map(r => r.duration_sec)) : best))}
  ${range === 'day' ? `<div class="card wide">${list}</div>` : `<div class="card wide">${body}</div>`}${topTasks(rs)}
  <div class="card half"><b id="formTitle">Ручний запис</b><input type="date" id="fd" value="${ymd(anchor)}"><input id="fl" placeholder="Тривалість, хв:сек (25:00)"><input id="ft" placeholder="Задача (необов’язково)"><input type="hidden" id="fid"><p><button id="add">Зберегти запис</button> <span id="msg"></span></p></div>
  <div class="card wide"><button id="exp">Експортувати CSV</button> <label>Імпортувати CSV <input type="file" id="imp" accept=".csv"></label><div id="report"></div></div></div>`;
}
function settings() {
  $('#view').innerHTML = '<div class="bento">' + SLIDERS.map(([k,n,a,b]) => `<div class="card tileset"><small>${n}</small>` + (k === 'every'
    ? `<select data-k="${k}">${Array.from({ length:b }, (_,i) => `<option ${cfg[k] === i+1 ? 'selected' : ''}>${i+1}</option>`).join('')}</select>`
    : `<input type="number" data-k="${k}" min="${a}" max="${b}" value="${cfg[k]}"><input type="range" data-k="${k}" min="${a}" max="${b}" value="${cfg[k]}">`) + '</div>').join('') + '<div class="card wide">' +
  Object.entries({autoNext:'Одразу запускати наступну фазу',sound:'Звуковий сигнал',repeat:'Повторювати сигнал кожні 30 с',notify:'Системні сповіщення',fade:'Напівпрозорість під час відліку',auto:'Запускати під час входу в систему'}).map(([k,n]) => `<label class="line">${n}<input type="checkbox" role="switch" data-c="${k}" ${cfg[k]?'checked':''}></label>`).join('') + '<p><small>Нові тривалості діють з наступної фази.</small></p></div></div>';
}
let restore = null;
async function open(v) {
  if (!restore && (innerWidth < 380 || innerHeight < 500)) { restore = [innerWidth, innerHeight]; await win.setSize(new T.dpi.LogicalSize(420, 600)); }
  $('main').hidden = true; $('#panel').hidden = false; $('#view').dataset.v = v; v === 'stats' ? stats() : settings();
}
async function back() {
  $('#panel').hidden = true; $('main').hidden = false;
  if (restore) { await win.setSize(new T.dpi.LogicalSize(...restore)); restore = null; }
}

function parseCSV(text) {
  const rows = [[]]; let f = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c !== '"') f += c; else if (text[i+1] === '"') { f += '"'; i++; } else q = false; }
    else if (c === '"') q = true; else if (c === ',') { rows.at(-1).push(f); f = ''; }
    else if (c === '\n') { rows.at(-1).push(f); f = ''; rows.push([]); } else if (c !== '\r') f += c; }
  if (f || rows.at(-1).length) rows.at(-1).push(f); else rows.pop();
  return rows;
}
async function importCSV(file) {
  const [head, ...rows] = parseCSV((await file.text()).replace(/^\uFEFF/, ''));
  if (String(head) !== String(COLS)) return $('#report').textContent = 'Невірний заголовок. Очікується: ' + COLS;
  const ids = new Set(records.map(r => r.id)), bad = []; let ok = 0, dup = 0;
  for (const [i, row] of rows.entries()) {
    const r = Object.fromEntries(COLS.map((c, j) => [c, row[j]]));
    if (row.length !== 8 || !r.id || !NAMES[r.type] || !/^\d{4}-\d\d-\d\d$/.test(r.date) || !/^\d\d:\d\d(:\d\d)?$/.test(r.start_time) || !/^\d+$/.test(r.duration_sec) || !/^\d+$/.test(r.overtime_sec)) { bad.push(i+2); continue; }
    if (ids.has(r.id)) { dup++; continue; }
    r.duration_sec = +r.duration_sec; r.overtime_sec = +r.overtime_sec; ids.add(r.id); await save(r); ok++;
  }
  $('#report').textContent = `Додано: ${ok}. Пропущено дублів: ${dup}. Хибні рядки: ${bad.join(', ') || 'немає'}.`;
}

let full = false;
async function setFull(v) { full = v; await win.setFullscreen(v); document.body.classList.toggle('full', v); $('#full').classList.toggle('on', v); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && full) setFull(false); });
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (b.id === 'play') toggle();
  else if (b.id === 'skip') skip();
  else if (b.id === 'pin') { cfg.pin = !cfg.pin; b.classList.toggle('on', cfg.pin); win.setAlwaysOnTop(cfg.pin); put('cfg', cfg); }
  else if (b.id === 'full') setFull(!full);
  else if (b.id === 'min') win.minimize();
  else if (b.id === 'close') { await put('state', st); win.close(); }
  else if (b.id === 'back') back();
  else if (x.v) open(x.v);
  else if (x.range) { range = x.range; stats(); }
  else if (x.del) { if (b.textContent !== 'Точно?') b.textContent = 'Точно?'; else { await run('DELETE FROM records WHERE id=$1', [x.del]); load(); } }
  else if (x.edit) { const r = records.find(r => r.id === x.edit); $('#fid').value = r.id; $('#fd').value = r.date; $('#fl').value = clock(r.duration_sec); $('#ft').value = r.task; $('#formTitle').textContent = 'Редагування запису'; $('#fl').focus(); }
  else if (b.id === 'add') {
    const m = $('#fl').value.match(/^(\d+):([0-5]\d)$/), sec = m ? +m[1]*60 + +m[2] : 0;
    if (!sec || !$('#fd').value) return $('#msg').textContent = 'Вкажіть дату й тривалість як хв:сек';
    const old = records.find(r => r.id === $('#fid').value);
    save({ id:crypto.randomUUID(), type:'session', start_time:hms(new Date()), source:'manual', ...old, date:$('#fd').value, duration_sec:sec, overtime_sec:old ? Math.min(old.overtime_sec, sec) : 0, task:$('#ft').value.trim() });
  }
  else if (b.id === 'exp') {
    const csv = [COLS.join(','), ...records.map(r => COLS.map(c => /[",\r\n]/.test(r[c]) ? `"${String(r[c]).replace(/"/g,'""')}"` : r[c]).join(','))].join('\r\n');
    try { $('#report').textContent = 'Збережено: ' + await invoke('export_csv', { name:`timer-${ymd(new Date())}.csv`, data:csv }); } catch (err) { $('#report').textContent = 'Не вдалося зберегти: ' + err; }
  }
});
document.addEventListener('input', e => { const k = e.target.dataset.k; if (k && e.target.type === 'range') { cfg[k] = +e.target.value; $(`input[type=number][data-k=${k}]`).value = cfg[k]; } if (e.target.id === 'task') st.task = e.target.value.trim(); });
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'anchor' && t.value) { anchor = new Date(t.value + 'T12:00'); stats(); }
  if (t.id === 'imp') importCSV(t.files[0]);
  if (t.dataset.c) { cfg[t.dataset.c] = t.checked; if (t.dataset.c === 'auto') await invoke(`plugin:autostart|${t.checked ? 'enable' : 'disable'}`); }
  const k = t.dataset.k;
  if (k) {
    const [,, a, b] = SLIDERS.find(x => x[0] === k);
    if (t.value) cfg[k] = Math.min(b, Math.max(a, Math.round(+t.value)));
    t.value = cfg[k]; const r = $(`input[type=range][data-k=${k}]`); if (r) r.value = cfg[k];
    if (!st.running && !st.ms) { st.plan = cfg[st.phase]*60000; put('state', st); }
  }
  if (t.dataset.c || k) { put('cfg', cfg); draw(); }
});

(async () => {
  db = await invoke('plugin:sql|load', { db:'sqlite:timer.db' });
  await run('CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)');
  await run('CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,type TEXT,date TEXT,start_time TEXT,duration_sec INTEGER,overtime_sec INTEGER,task TEXT,source TEXT)');
  for (const { k, v } of await sel('SELECT * FROM kv')) Object.assign(k === 'cfg' ? cfg : st, JSON.parse(v));
  st.running = false; if (!st.ms) st.plan = cfg[st.phase]*60000;
  $('#task').value = st.task; $('#pin').classList.toggle('on', cfg.pin); win.setAlwaysOnTop(cfg.pin);
  await load(); draw();
  if (window.Notification && Notification.permission !== 'granted') Notification.requestPermission();
  T.event.listen('tick', ({ payload }) => {
    if (!st.running) return;
    if (payload < 0) st.running = false; else advance(payload);
    draw(); if (payload < 0 || (saved += payload) >= 3000) { saved = 0; put('state', st); }
  });
})();
