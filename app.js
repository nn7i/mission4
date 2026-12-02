'use strict';

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateAr = d => new Date(d + 'T12:00').toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' });
const fmt = sec => {
  const s = Math.max(0, Math.round(sec)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s % 60);
};
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, n) => shuffle(a).slice(0, n);
const go = (h, replace) => replace ? location.replace('#/' + h) : (location.hash = '#/' + h);
const isObj = q => q.type === 'mcq' || q.type === 'tf';
const KIND = { study: 'مذاكرة', review: 'مراجعة', essay: 'مقالي', mock: 'اختبار تجريبي', rehearse: 'بروفة العرض' };
const TYPE = { mcq: 'اختيار', tf: 'صح/خطأ', short: 'قصير', essay: 'مقالي' };

/* ---------- storage ---------- */
const getJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const setJSON = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
// progress (exported/imported) — everything is keyed by id, never by position
const KEY = 'mission4', ACTIVE = 'mission4-active', MOCK = 'mission4-mock';
const blank = () => ({ sessions: {}, days: {}, chapters: {}, questions: {}, mocks: [], rehearsals: [] });
let P = Object.assign(blank(), getJSON(KEY));
const save = () => setJSON(KEY, P);

function recordChapter(id, correct, total) {
  const pct = Math.round(correct / total * 100);
  const r = P.chapters[id] || { best: 0, correct: 0, total: 0 };
  P.chapters[id] = { ...r, last: pct, best: Math.max(r.best, pct), correct: r.correct + correct, total: r.total + total, date: dayKey() };
  save();
}
// marks a study day (for the streak) and, if given, a plan session as done
function markDone(sessionId, score) {
  P.days[dayKey()] = true;
  if (sessionId) P.sessions[sessionId] = { date: dayKey(), score };
  save();
}
function streak() {
  const d = new Date();
  if (!P.days[dayKey(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (P.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* ---------- data ---------- */
let D, CH = {}, problems = [];
const subj = id => D.subjects.find(s => s.id === id);
const subjName = id => subj(id)?.name || (id === 'ps' ? 'Public Speaking' : id);
const allSessions = () => D.plan.flatMap(d => (d.sessions || []).map(s => ({ ...s, date: d.date })));
const weakChapters = () => Object.values(CH).filter(x => P.chapters[x.c.id]?.last < 70);
function nextSession() {
  const t = dayKey(), open = allSessions().filter(s => s.date <= t && !P.sessions[s.id]);
  return open.find(s => s.date === t) || open[0];
}
function findSession(key) {
  if (!key?.startsWith('review:')) return allSessions().find(x => x.id === key);
  const x = CH[key.slice(7)];
  return x && { id: null, kind: 'review', subject: x.s.id, chapter: x.c.id, label: x.c.title };
}

// checks a new data.json so mistakes show up as a clear list instead of a blank screen
function validate() {
  const out = [], seen = new Set();
  const id = (v, what) => {
    if (!v) out.push(`${what} بدون id`);
    else if (seen.has(what + v)) out.push(`id مكرر (${what}): ${v}`);
    else seen.add(what + v);
  };
  const badDate = d => isNaN(Date.parse(d));
  D.subjects.forEach(s => {
    id(s.id, 'مادة');
    if (badDate(s.examDate)) out.push(`examDate غير صالح: ${s.id}`);
    s.chapters.forEach(c => {
      id(c.id, 'فصل');
      (c.questions || []).forEach(q => {
        id(q.id, 'سؤال');
        if (!TYPE[q.type]) out.push(`نوع سؤال غير معروف: ${q.id}`);
        else if (q.type === 'mcq' && !(Array.isArray(q.options) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length)) out.push(`mcq غير صالح: ${q.id}`);
        else if (q.type === 'tf' && typeof q.answer !== 'boolean') out.push(`tf غير صالح: ${q.id}`);
        else if (!isObj(q) && !(q.points || []).length) out.push(`سؤال بدون points: ${q.id}`);
      });
    });
  });
  allSessions().forEach(s => {
    id(s.id, 'جلسة');
    if (badDate(s.date)) out.push(`تاريخ غير صالح في الخطة: ${s.date}`);
    if (!KIND[s.kind]) out.push(`نوع جلسة غير معروف: ${s.id} (${s.kind})`);
    else if (s.kind !== 'rehearse' && !subj(s.subject)) out.push(`الجلسة ${s.id}: مادة غير موجودة "${s.subject}"`);
    if (s.chapter && !CH[s.chapter]) out.push(`الجلسة ${s.id}: فصل غير موجود "${s.chapter}"`);
    else if ((s.kind === 'study' || s.kind === 'review') && !s.chapter) out.push(`الجلسة ${s.id}: بدون chapter`);
  });
  const p = D.presentation;
  if (p) {
    if (!(p.slides || []).length) out.push('العرض بدون شرائح');
    if (badDate(p.examDate)) out.push('examDate العرض غير صالح');
  }
  return out;
}

/* ---------- timers & alerts ---------- */
let tick = null, lock = null, pending = null; // pending = plan session id waiting for a mock/rehearsal
function stopTick() { clearInterval(tick); tick = null; }
// countdown from `sec`, or resumed from a saved {end, left, paused}; first step runs async so callers finish setup
function countdown(sec, onTick, onEnd, saved) {
  let { end, left, paused } = saved || { end: Date.now() + sec * 1000, left: sec, paused: false };
  const t = {
    get paused() { return paused; },
    state: () => ({ end, left, paused }),
    left: () => paused ? left : Math.max(0, (end - Date.now()) / 1000),
    pause() { if (!paused) { left = t.left(); paused = true; } },
    resume() { if (paused) { end = Date.now() + left * 1000; paused = false; } },
  };
  stopTick();
  const me = tick = setInterval(step, 500);
  function step() { if (tick !== me) return; const l = t.left(); onTick(l); if (l <= 0) { stopTick(); onEnd(); } }
  setTimeout(step);
  return t;
}
async function keepAwake() { try { lock = await navigator.wakeLock.request('screen'); } catch {} }
function askNotify() { try { if (window.Notification?.permission === 'default') Notification.requestPermission(); } catch {} }
async function notify(text) {
  try {
    if (!navigator.userActivation?.hasBeenActive) throw 0; // vibrate/sound need a prior tap
    navigator.vibrate?.([300, 100, 300]);
    const a = new AudioContext(), o = a.createOscillator();
    o.connect(a.destination); o.frequency.value = 660; o.start(); o.stop(a.currentTime + 0.6);
  } catch {}
  try {
    if (Notification.permission === 'granted')
      (await navigator.serviceWorker.ready).showNotification('Mission 4.0', { body: text, icon: 'icon-192.png', tag: 'mission4', vibrate: [300, 100, 300] });
  } catch {}
}

/* ---------- question cards ---------- */
// mcq / tf. exam=true: select only, graded later via el.grade(); st/onSave keep the choice across reloads
function objCard(q, cb, exam, st = {}, onSave = () => {}) {
  const el = document.createElement('div');
  el.className = 'card q'; el.dir = 'ltr';
  const tf = q.type === 'tf', opts = tf ? ['True', 'False'] : q.options || [];
  const right = tf ? (q.answer ? 0 : 1) : q.answer;
  el.innerHTML = `<p class="qt">${esc(q.q)}</p>${opts.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('')}<p class="explain" hidden></p>`;
  const btns = [...el.querySelectorAll('.opt')];
  const reveal = i => {
    const ok = i === right;
    btns.forEach((b, j) => { b.disabled = true; b.classList.toggle('ok', j === right); b.classList.toggle('bad', j === i && !ok); });
    const ex = $('.explain', el);
    ex.hidden = false; ex.textContent = (ok ? '✔ Correct. ' : i == null ? '✘ Not answered. ' : '✘ ') + (q.explain || '');
    P.questions[q.id] = { pct: ok ? 100 : 0, date: dayKey() }; save();
    return ok;
  };
  const choose = i => { st.chosen = i; btns.forEach((x, j) => x.classList.toggle('sel', j === i)); };
  btns.forEach((b, i) => b.onclick = () => {
    if (exam) { choose(i); onSave(); return; }
    const ok = reveal(i);
    if (cb) cb(ok);
  });
  if (exam) {
    if (st.chosen != null) choose(st.chosen);
    el.grade = () => reveal(st.chosen ?? null);
  }
  return el;
}

// short / essay: write, reveal model answer, tick covered points -> %. el.open() reveals (used when restoring)
function writtenCard(q, onPct, st = {}, onSave = () => {}) {
  const el = document.createElement('div');
  el.className = 'card q'; el.dir = 'ltr';
  el.innerHTML = `<p class="qt">${esc(q.q)}</p>
    <textarea rows="${q.type === 'essay' ? 10 : 5}" placeholder="Write your answer…"></textarea>
    <button class="btn reveal" dir="rtl">إظهار الإجابة النموذجية</button>
    <div class="model" hidden>
      <h3>Model answer</h3><p>${esc(q.modelAnswer)}</p>
      <h3>Tick the points you covered</h3>
      ${(q.points || []).map(p => `<label><input type="checkbox"> <span>${esc(p)}</span></label>`).join('')}
      <p class="pct"></p>
    </div>`;
  const ta = $('textarea', el), boxes = [...el.querySelectorAll('.model input')];
  ta.value = st.text || '';
  ta.oninput = () => { st.text = ta.value; onSave(); };
  (st.checks || []).forEach(i => { if (boxes[i]) boxes[i].checked = true; });
  const upd = () => {
    st.checks = boxes.flatMap((b, i) => b.checked ? [i] : []);
    const pct = boxes.length ? Math.round(st.checks.length / boxes.length * 100) : 0;
    $('.pct', el).textContent = pct + '%';
    onSave(); onPct(pct);
  };
  el.open = () => { $('.reveal', el).hidden = true; $('.model', el).hidden = false; st.open = true; upd(); };
  $('.reveal', el).onclick = el.open;
  boxes.forEach(b => b.onchange = upd);
  return el;
}
const saveQ = q => pct => { P.questions[q.id] = { pct, date: dayKey() }; save(); };

/* ---------- screens ---------- */
const sessionCard = s => {
  const done = P.sessions[s.id];
  return `<a class="card row ${done ? 'done' : ''}" href="#/session/${encodeURIComponent(s.id)}">
    <span><span class="tag">${KIND[s.kind] || esc(s.kind)}</span> <span dir="ltr">${esc(s.label)}</span></span>
    <span>${done ? '✔' + (done.score != null ? ` <small>${done.score}%</small>` : '') : ''}</span></a>`;
};

function home() {
  const now = Date.now();
  const exams = [...D.subjects.map(s => ({ name: s.name, t: Date.parse(s.examDate) })),
    D.presentation && { name: 'Public Speaking', t: Date.parse(D.presentation.examDate) }]
    .filter(e => e && e.t > now).sort((a, b) => a.t - b.t);
  const next = exams[0], t = dayKey();
  const today = D.plan.find(d => d.date === t)?.sessions || [];
  const weak = weakChapters();
  // an unfinished session/mock (app was closed mid-way) takes the big button
  let act = getJSON(ACTIVE), actS = act && findSession(act.key);
  if (act && (!actS || (actS.id && P.sessions[actS.id]))) { setJSON(ACTIVE, null); actS = null; }
  const mk = getJSON(MOCK), nx = nextSession();
  const big = actS ? `<a class="btn primary huge" href="#/session/${encodeURIComponent(act.key)}">متابعة الجلسة<small dir="ltr">${esc(actS.label)}</small></a>`
    : nx ? `<a class="btn primary huge" href="#/session/${encodeURIComponent(nx.id)}">ابدأ الجلسة
        <small dir="ltr">${esc(nx.label)}</small>${nx.date < t ? '<small>(جلسة متأخرة)</small>' : ''}</a>`
    : '<p class="card center muted">أنهيت جلسات اليوم ✔</p>';
  app.innerHTML = `
    <header class="top"><h1>Mission 4.0</h1><span class="tag">🔥 ${streak()} يوم متتالي</span></header>
    ${problems.length ? `<details class="card warn"><summary>⚠ مشاكل في data.json (${problems.length})</summary>
      <ul>${problems.slice(0, 30).map(p => `<li>${esc(p)}</li>`).join('')}</ul></details>` : ''}
    ${next ? `<section class="card"><small class="muted">الامتحان القادم</small><div dir="ltr"><b>${esc(next.name)}</b></div><div class="big" id="cd"></div></section>`
      : '<section class="card center">انتهت الامتحانات 🎉</section>'}
    ${mk && subj(mk.sid) ? `<a class="card row" href="#/mock/${mk.sid}"><span>اختبار تجريبي غير مكتمل — <span dir="ltr">${esc(subjName(mk.sid))}</span></span><span class="tag">متابعة</span></a>` : ''}
    ${big}
    <h2>جلسات اليوم</h2>
    ${today.length ? today.map(sessionCard).join('') : '<p class="muted">لا توجد جلسات مخطّطة اليوم.</p>'}
    <a class="link" href="#/plan">عرض الخطة كاملة ←</a>
    ${weak.length ? `<h2>مقترح للمراجعة (أقل من 70%)</h2>${weak.map(x => `
      <a class="card row" href="#/session/review:${encodeURIComponent(x.c.id)}">
        <span dir="ltr">${esc(x.c.title)}</span><span class="tag weak">ضعيف ${P.chapters[x.c.id].last}%</span></a>`).join('')}` : ''}`;
  if (next) {
    const upd = () => { const s = Math.max(0, (next.t - Date.now()) / 1000); $('#cd').textContent = `${Math.floor(s / 86400)} يوم و ${Math.floor(s % 86400 / 3600)} ساعة`; };
    upd(); tick = setInterval(upd, 60000);
  }
}

function plan() {
  const t = dayKey();
  app.innerHTML = `<div class="bar"><a class="x" href="#/">→</a><h1>الخطة كاملة</h1></div>` +
    D.plan.map(d => `<h2>${dateAr(d.date)}${d.date === t ? ' — اليوم' : ''}</h2>${(d.sessions || []).map(sessionCard).join('')}`).join('');
}

function session(key) {
  const s = findSession(key);
  if (!s) return go('', true);
  if (s.kind === 'mock') { pending = s.id; return go('mock/' + s.subject, true); }
  if (s.kind === 'rehearse') { pending = s.id; return go('pres/rehearse', true); }
  keepAwake(); askNotify();
  const a = getJSON(ACTIVE);
  (s.kind === 'essay' ? essaySession : studySession)(s, CH[s.chapter], key, a?.key === key ? a : null);
}
const sessionBar = s => `<div class="bar"><a class="x" href="#/">✕</a><span dir="ltr">${esc(s.label)}</span><span class="tag">${KIND[s.kind] || ''}</span></div>`;
const finishSession = (s, pct) => { setJSON(ACTIVE, null); markDone(s.id, pct); go('break', true); };

function studySession(s, x, key, saved) {
  const c = x?.c || { topics: [], questions: [] };
  if (saved?.phase === 'quiz') return quiz(saved.qids);
  const a = { key, phase: 'timer', checks: saved?.checks || [] };
  app.innerHTML = `${sessionBar(s)}
    <div class="timer" id="t"></div>
    <div class="btns"><button class="btn" id="pp">إيقاف مؤقت</button><button class="btn" id="early">أنهيت مبكرًا</button></div>
    ${c.topics?.length ? `<h2>المواضيع</h2><ul class="checks" dir="ltr">${c.topics.map((t, i) =>
      `<li><label><input type="checkbox" data-i="${i}" ${a.checks.includes(i) ? 'checked' : ''}> <span>${esc(t)}</span></label></li>`).join('')}</ul>` : ''}`;
  const t = countdown(25 * 60, l => $('#t').textContent = fmt(l), () => { notify('انتهى وقت المذاكرة — وقت الاختبار السريع'); quiz(); }, saved?.timer);
  const persist = () => setJSON(ACTIVE, { ...a, timer: t.state() });
  const ppText = () => $('#pp').textContent = t.paused ? 'استئناف' : 'إيقاف مؤقت';
  persist(); ppText();
  $('#pp').onclick = () => { t.paused ? t.resume() : t.pause(); ppText(); persist(); };
  $('#early').onclick = () => { stopTick(); quiz(); };
  app.querySelectorAll('.checks input').forEach(b => b.onchange = () => {
    a.checks = [...app.querySelectorAll('.checks input:checked')].map(x => +x.dataset.i); persist();
  });

  function quiz(qids) {
    const pool = (c.questions || []).filter(isObj);
    let qs = (qids || []).map(id => pool.find(q => q.id === id)).filter(Boolean);
    if (!qs.length) qs = pick(pool, 5);
    setJSON(ACTIVE, { key, phase: 'quiz', qids: qs.map(q => q.id) });
    let correct = 0, answered = 0;
    app.innerHTML = `${sessionBar(s)}<h2>اختبار سريع — ${qs.length} أسئلة</h2><div id="qs"></div><div id="end"></div>`;
    const end = () => {
      const pct = qs.length ? Math.round(correct / qs.length * 100) : null;
      $('#end').innerHTML = `<div class="card center">${qs.length ? `<div class="big" dir="ltr">${correct} / ${qs.length}</div><p>${pct}%</p>` : '<p class="muted">لا توجد أسئلة لهذا الفصل.</p>'}
        <button class="btn primary" id="done">تم — إنهاء الجلسة</button></div>`;
      $('#done').onclick = () => { if (qs.length) recordChapter(c.id, correct, qs.length); finishSession(s, pct); };
      $('#end').scrollIntoView({ behavior: 'smooth' });
    };
    qs.forEach(q => $('#qs').append(objCard(q, ok => { correct += ok; if (++answered === qs.length) end(); })));
    if (!qs.length) end();
  }
}

function essaySession(s, x, key, saved) {
  const essays = cs => cs.flatMap(c => c.questions || []).filter(q => q.type === 'essay');
  const all = essays(subj(s.subject)?.chapters || []);
  const pool = x && essays([x.c]).length ? essays([x.c]) : all;
  const q = all.find(q => q.id === saved?.qid) || pick(pool, 1)[0];
  const a = { key, qid: q?.id, w: saved?.w || {}, rang: saved?.rang };
  app.innerHTML = `${sessionBar(s)}<div class="timer small" id="t"></div><div id="q"></div><div id="end"></div>`;
  const t = countdown(25 * 60, l => $('#t').textContent = fmt(l), () => {
    if (!a.rang) { a.rang = true; persist(); notify('انتهى وقت الكتابة — قيّم إجابتك'); }
  }, saved?.timer);
  const persist = () => setJSON(ACTIVE, { ...a, timer: t.state() });
  persist();
  const finish = pct => {
    $('#end').innerHTML = `<button class="btn primary" id="done">تم — إنهاء الجلسة${pct != null ? ` (${pct}%)` : ''}</button>`;
    $('#done').onclick = () => finishSession(s, pct);
  };
  if (!q) { $('#q').innerHTML = '<p class="card muted">لا يوجد سؤال مقالي لهذه المادة.</p>'; return finish(null); }
  const el = writtenCard(q, pct => { saveQ(q)(pct); finish(pct); }, a.w, persist);
  $('#q').append(el);
  if (a.w.open) el.open();
}

function brk() {
  app.innerHTML = `<div class="bar"><a class="x" href="#/">✕</a><span>أحسنت! خذ استراحة</span></div>
    <div class="timer" id="t">05:00</div>
    <div class="btns"><button class="btn primary" id="go">ابدأ استراحة 5 دقائق</button><a class="btn" href="#/">تخطي</a></div>`;
  $('#go').onclick = e => {
    e.currentTarget.hidden = true;
    countdown(5 * 60, l => $('#t').textContent = fmt(l), () => {
      notify('انتهت الاستراحة — وقت الجلسة التالية');
      $('#t').textContent = 'انتهت الاستراحة'; $('#t').className = 'timer small';
    });
  };
}

function bank(sid, cid, type = 'mcq') {
  if (!sid) {
    app.innerHTML = `<h1>بنك الأسئلة</h1>` + D.subjects.map(s => `
      <a class="card row" href="#/bank/${s.id}"><span dir="ltr">${esc(s.name)}</span><span class="tag">${s.chapters.length} فصول</span></a>`).join('');
    return;
  }
  const s = subj(sid);
  if (!s) return go('bank', true);
  if (!cid) {
    app.innerHTML = `<div class="bar"><a class="x" href="#/bank">→</a><span dir="ltr">${esc(s.name)}</span></div>
      <a class="btn primary" href="#/mock/${s.id}">اختبار تجريبي كامل (ساعتان)</a>` +
      s.chapters.map(c => `<a class="card row" href="#/bank/${s.id}/${c.id}"><span dir="ltr">${esc(c.title)}</span><span class="tag">${(c.questions || []).length}</span></a>`).join('');
    return;
  }
  const c = s.chapters.find(c => c.id === cid);
  if (!c) return go('bank/' + sid, true);
  const qs = (c.questions || []).filter(q => q.type === type);
  app.innerHTML = `<div class="bar"><a class="x" href="#/bank/${s.id}">→</a><span dir="ltr">${esc(c.title)}</span></div>
    <nav class="tabs">${Object.keys(TYPE).map(t => `<a class="${t === type ? 'on' : ''}" href="#/bank/${s.id}/${c.id}/${t}">${TYPE[t]} (${(c.questions || []).filter(q => q.type === t).length})</a>`).join('')}</nav>
    <div id="qs">${qs.length ? '' : '<p class="muted">لا توجد أسئلة من هذا النوع.</p>'}</div>`;
  qs.forEach(q => $('#qs').append(isObj(q) ? objCard(q) : writtenCard(q, saveQ(q))));
}

function progress() {
  const html = D.subjects.map(s => {
    const recs = s.chapters.map(c => P.chapters[c.id]).filter(Boolean);
    const correct = recs.reduce((a, r) => a + r.correct, 0), total = recs.reduce((a, r) => a + r.total, 0);
    const est = total ? Math.round(correct / total * 500) / 10 : null;
    const mocks = P.mocks.filter(m => m.subject === s.id), lastMock = mocks[mocks.length - 1];
    return `<section class="card">
      <div class="row"><b dir="ltr">${esc(s.name)}</b><span><b dir="ltr">${est ?? '—'}</b> / 50 <small class="muted">(الهدف 43)</small></span></div>
      <div class="meter"><i style="width:${(est || 0) * 2}%"></i><b title="43/50"></b></div>
      ${lastMock ? `<small class="muted">آخر اختبار تجريبي: <span dir="ltr">${lastMock.score} / 50</span> (${mocks.length} محاولات)</small>` : ''}
      <table><tr><th>الفصل</th><th>آخر</th><th>أفضل</th></tr>
      ${s.chapters.map(c => { const r = P.chapters[c.id]; return `<tr><td dir="ltr">${esc(c.title)}</td>
        <td>${r ? r.last + '%' : '—'} ${r?.last < 70 ? '<span class="tag weak">ضعيف</span>' : ''}</td><td>${r ? r.best + '%' : '—'}</td></tr>`; }).join('')}
      </table>
      <a class="link" href="#/mock/${s.id}">اختبار تجريبي ←</a>
    </section>`;
  }).join('');
  const reh = P.rehearsals[P.rehearsals.length - 1];
  app.innerHTML = `<h1>التقدم</h1>${html}
    ${D.presentation ? `<section class="card"><div class="row"><b dir="ltr">Public Speaking</b><span>${P.rehearsals.length} بروفات</span></div>
      ${reh ? `<small class="muted">آخر بروفة: <span dir="ltr">${fmt(reh.total)}</span> من ${D.presentation.targetMinutes} دقيقة</small>` : ''}</section>` : ''}
    <h2>نسخة احتياطية</h2>
    <div class="btns"><button class="btn" id="exp">تصدير التقدم</button><button class="btn" id="imp">استيراد</button></div>
    <input type="file" id="file" accept="application/json,.json">`;
  $('#exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' }));
    a.download = `mission4-progress-${dayKey()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#imp').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    try {
      const obj = JSON.parse(await e.target.files[0].text());
      if (!obj || typeof obj !== 'object' || !obj.sessions) throw 0;
      if (!confirm('سيتم استبدال التقدم الحالي بالملف. متابعة؟')) return;
      P = Object.assign(blank(), obj); save(); route();
    } catch { alert('الملف غير صالح.'); }
  };
}

// mock exam state is saved after every answer, so closing the app doesn't lose it; the 2h clock keeps running
function mock(sid) {
  const s = subj(sid);
  if (!s) return go('bank', true);
  let M = getJSON(MOCK);
  if (M && M.sid !== sid) {
    if (!confirm(`لديك اختبار تجريبي غير مكتمل (${subjName(M.sid)}). حذفه وبدء اختبار جديد؟`)) return go('mock/' + M.sid, true);
    M = null;
  }
  const all = s.chapters.flatMap(c => c.questions || []);
  const spec = [['mcq', 'الاختيار من متعدد', 10, 10], ['tf', 'صح أو خطأ', 10, 10], ['short', 'أسئلة قصيرة', 4, 20], ['essay', 'أسئلة مقالية', 2, 10]];
  M ||= { sid, end: Date.now() + 2 * 3600e3, st: {}, submitted: false,
    qids: spec.map(([type, , n]) => pick(all.filter(q => q.type === type), n).map(q => q.id)) };
  M.pending ||= pending; pending = null;
  const persist = () => setJSON(MOCK, M);
  persist();
  const parts = spec.map(([, title, , w], i) => ({ title, w, qs: (M.qids[i] || []).map(id => all.find(q => q.id === id)).filter(Boolean) }));
  const res = {}, cards = [];
  app.innerHTML = `<div class="bar sticky-top"><button class="x" id="exit">✕</button><span dir="ltr">${esc(s.name)} — Mock</span><span class="tag" id="t" dir="ltr"></span></div>
    ${parts.map((p, i) => `<h2>${p.title} <small>(${p.w} درجات)</small></h2><div id="p${i}">${p.qs.length ? '' : '<p class="muted">لا توجد أسئلة.</p>'}</div>`).join('')}
    <div class="sticky" id="foot"><button class="btn primary" id="submit">تسليم الإجابات</button></div>`;
  parts.forEach((p, i) => p.qs.forEach(q => {
    const st = M.st[q.id] ||= {};
    const el = isObj(q) ? objCard(q, null, true, st, persist)
      : writtenCard(q, pct => { res[q.id] = pct; saveQ(q)(pct); showTotal(); }, st, persist);
    if (!el.grade) $('.reveal', el).hidden = true;
    cards.push([q, el]); $('#p' + i).append(el);
  }));
  // each part's weight × average % of its questions; rescaled to 50 if a part has no questions
  const score = () => {
    let got = 0, max = 0;
    parts.forEach(p => { if (!p.qs.length) return; max += p.w; got += p.w * p.qs.reduce((a, q) => a + (res[q.id] || 0), 0) / p.qs.length / 100; });
    return max ? Math.round(got / max * 500) / 10 : 0;
  };
  const showTotal = () => {
    $('#foot').innerHTML = `<div class="row"><b>النتيجة: <span dir="ltr">${score()} / 50</span></b><button class="btn primary auto" id="save">حفظ النتيجة</button></div>
      <small class="muted">اكشف الإجابات النموذجية للأسئلة القصيرة والمقالية وحدد النقاط التي غطيتها.</small>`;
    $('#save').onclick = () => {
      P.mocks.push({ subject: sid, date: dayKey(), score: score() });
      markDone(M.pending, Math.round(score() * 2));
      setJSON(MOCK, null);
      go('progress');
    };
  };
  const submit = () => {
    stopTick(); M.submitted = true; persist();
    $('#t').textContent = 'انتهى';
    cards.forEach(([q, el]) => {
      if (el.grade) res[q.id] = el.grade() ? 100 : 0;
      else if (M.st[q.id].open) el.open();
      else $('.reveal', el).hidden = false;
    });
    showTotal();
  };
  $('#submit').onclick = () => confirm('تسليم الاختبار الآن؟') && submit();
  if (M.submitted) submit();
  else countdown((M.end - Date.now()) / 1000, l => $('#t').textContent = fmt(l), () => { notify('انتهى وقت الاختبار التجريبي'); submit(); });
  $('#exit').onclick = () => {
    if (!confirm('إلغاء الاختبار وحذف إجاباته؟\n(للخروج مؤقتًا استخدم زر الرجوع — إجاباتك محفوظة)')) return;
    setJSON(MOCK, null); go('progress');
  };
}

function pres(mode = 'cards') {
  const p = D.presentation;
  if (!p) { app.innerHTML = '<p class="card muted">لا يوجد عرض في data.json.</p>'; return; }
  const sl = p.slides || [];
  const tabs = { cards: 'الشرائح', drill: 'بطاقات الحفظ', rehearse: 'بروفة' };
  app.innerHTML = `<h1 dir="ltr">${esc(p.title)}</h1>
    <nav class="tabs">${Object.keys(tabs).map(k => `<a class="${k === mode ? 'on' : ''}" href="#/pres/${k}">${tabs[k]}</a>`).join('')}</nav><div id="v"></div>`;
  const v = $('#v');
  const slideHtml = s => `<div class="card" dir="ltr"><span class="slide-no">Slide ${s.n} · ${fmt(s.targetSeconds || 0)}</span><h3>${esc(s.title)}</h3>
    ${(s.keyLines || []).map(l => `<p class="key">${esc(l)}</p>`).join('')}<p class="cues">${esc(s.cues)}</p></div>`;

  if (mode === 'cards') v.innerHTML = sl.map(slideHtml).join('');

  if (mode === 'drill') {
    let i = 0;
    const draw = () => {
      const s = sl[i];
      v.innerHTML = `<p class="muted center">${i + 1} / ${sl.length}</p>
        <div id="c"><div class="card center" dir="ltr"><span class="slide-no">Slide ${s.n}</span><h3 class="key">${esc(s.title)}</h3></div>
        <button class="btn primary" id="rev">قلها بصوت عالٍ… ثم اضغط للإظهار</button></div>
        <div class="btns"><button class="btn" id="prev">السابق</button><button class="btn" id="nxt">التالي</button></div>`;
      $('#rev').onclick = () => { $('#c').innerHTML = slideHtml(s); };
      $('#prev').onclick = () => { i = (i - 1 + sl.length) % sl.length; draw(); };
      $('#nxt').onclick = () => { i = (i + 1) % sl.length; draw(); };
    };
    if (sl.length) draw();
  }

  if (mode === 'rehearse') {
    const target = p.targetMinutes * 60;
    v.innerHTML = `<p class="muted">اضغط "التالي" عند الانتقال لكل شريحة. الهدف: ${p.targetMinutes} دقيقة.</p>
      <button class="btn primary huge" id="start">ابدأ البروفة</button>
      ${P.rehearsals.length ? `<h2>سجل البروفات</h2><table><tr><th>التاريخ</th><th>المدة</th><th>شرائح طويلة</th></tr>
        ${P.rehearsals.slice(-15).reverse().map(r => `<tr class="${r.total > target ? 'over' : ''}"><td>${dateAr(r.date)}</td><td dir="ltr">${fmt(r.total)}</td>
        <td>${r.slides.filter(x => x.sec > x.target).map(x => x.n).join('، ') || '—'}</td></tr>`).join('')}</table>` : ''}`;
    $('#start').onclick = () => rehearse(p, sl);
  }
}

function rehearse(p, sl) {
  if (!sl.length) return;
  document.body.classList.add('focus');
  keepAwake();
  const times = [], start = Date.now();
  let i = 0, slideStart = start;
  const draw = () => {
    const s = sl[i];
    app.innerHTML = `<div class="bar"><button class="x" id="quit">✕</button><span>شريحة ${i + 1} من ${sl.length}</span><span class="tag" id="tt" dir="ltr"></span></div>
      <div class="timer" id="st">00:00</div><p class="center muted" dir="ltr">target ${fmt(s.targetSeconds || 0)}</p>
      <div class="card" dir="ltr"><h3>${esc(s.title)}</h3>${(s.keyLines || []).map(l => `<p class="key">${esc(l)}</p>`).join('')}<p class="cues">${esc(s.cues)}</p></div>
      <button class="btn primary huge" id="next">${i < sl.length - 1 ? 'التالي' : 'إنهاء'}</button>`;
    $('#next').onclick = next;
    $('#quit').onclick = () => confirm('إلغاء البروفة؟') && route();
  };
  const next = () => {
    const now = Date.now();
    times.push(Math.round((now - slideStart) / 1000)); slideStart = now;
    if (++i < sl.length) return draw();
    stopTick();
    const rec = { date: dayKey(), total: times.reduce((a, b) => a + b, 0), slides: sl.map((s, k) => ({ n: s.n, sec: times[k], target: s.targetSeconds || 0 })) };
    P.rehearsals.push(rec);
    markDone(pending, null); pending = null;
    const target = p.targetMinutes * 60;
    app.innerHTML = `<h1>نتيجة البروفة</h1>
      <div class="card center"><div class="big" dir="ltr" style="${rec.total > target ? 'color:var(--bad)' : ''}">${fmt(rec.total)}</div><p class="muted">الهدف ${p.targetMinutes} دقيقة</p></div>
      <table><tr><th>الشريحة</th><th>الوقت</th><th>الهدف</th></tr>
      ${rec.slides.map((x, k) => `<tr class="${x.sec > x.target ? 'over' : ''}"><td dir="ltr">${x.n}. ${esc(sl[k].title)}</td><td dir="ltr">${fmt(x.sec)}</td><td dir="ltr">${fmt(x.target)}</td></tr>`).join('')}
      </table><div class="btns"><a class="btn primary" href="#/">تم</a><button class="btn" id="again">بروفة أخرى</button></div>`;
    $('#again').onclick = () => rehearse(p, sl);
  };
  draw();
  tick = setInterval(() => {
    const st = $('#st'); if (!st) return;
    const e = (Date.now() - slideStart) / 1000;
    st.textContent = fmt(e);
    st.classList.toggle('over', e > (sl[i].targetSeconds || Infinity));
    $('#tt').textContent = `${fmt((Date.now() - start) / 1000)} / ${p.targetMinutes}:00`;
  }, 250);
}

/* ---------- router ---------- */
const routes = { '': home, plan, session, break: brk, bank, progress, mock, pres };
function route() {
  stopTick();
  lock?.release().catch(() => {}); lock = null;
  const [name = '', ...args] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (!['session', 'mock', 'pres'].includes(name)) pending = null;
  document.body.classList.toggle('focus', ['session', 'break', 'mock'].includes(name));
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === (name === 'plan' ? '' : name)));
  window.scrollTo(0, 0);
  (routes[name] || home)(...args.filter(Boolean));
}

async function init() {
  try {
    D = await (await fetch('data.json', { cache: 'no-cache' })).json();
  } catch {
    app.innerHTML = '<p class="card">تعذّر تحميل data.json — تأكد أن الملف موجود وأنه JSON صالح.</p>';
    return;
  }
  D.subjects ||= []; D.plan ||= [];
  D.subjects.forEach(s => { s.chapters ||= []; s.chapters.forEach(c => CH[c.id] = { c, s }); });
  problems = validate();
  addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
