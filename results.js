/* results.js — sıralama, okul/ilçe/il karşılaştırma, madde analizi, dışa aktarma, karne */
'use strict';

const RS = { examId: '', data: null, analysis: null, tab: 'students', q: '', school: '', cls: '', topN: '', sort: { key: 'rGenel', dir: 1 }, cmpSchool: '', cmpIl: '' };

/** Sıralanabilir tablo. cols: [{k,label,num,get,fmt,cls}] */
function dataTable(cols, rows, opt) {
  opt = opt || {}; const sort = opt.sort || { key: null, dir: 1 }, box = h('div', { class: 'tablewrap' });
  const draw = () => {
    const col = cols.find(c => c.k === sort.key), list = rows.slice();
    if (col) list.sort((a, b) => { const x = col.get ? col.get(a) : a[col.k], y = col.get ? col.get(b) : b[col.k]; const r = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), 'tr'); return r * sort.dir; });
    const shown = list.slice(0, opt.limit || 2000);
    clear(box).append(h('table', null, h('thead', null, h('tr', null, cols.map(c => h('th', { class: (c.num ? 'num ' : '') + 'sortable', title: 'Sırala', onclick: () => { sort.dir = sort.key === c.k ? -sort.dir : 1; sort.key = c.k; draw(); } }, c.label + (sort.key === c.k ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''))))),
      h('tbody', null, shown.map(r => h('tr', { class: opt.mine && opt.mine(r) ? 'mine' : '', onclick: opt.onRow ? () => opt.onRow(r) : null, style: opt.onRow ? { cursor: 'pointer' } : null }, cols.map(c => { const v = c.get ? c.get(r) : r[c.k]; return h('td', { class: c.num ? 'num' : '' }, c.render ? c.render(r, v) : (c.num ? nf(v) : v)); }))))),
      list.length > shown.length ? h('div', { class: 'small muted', style: { padding: '.5rem' } }, `İlk ${shown.length} satır gösteriliyor (toplam ${list.length}). Hepsi için CSV indirin.`) : null);
  };
  draw(); box.redraw = draw; return box;
}
const barCell = (v, max, mine) => h('span', null, h('span', { class: 'bar' + (mine ? ' mine' : ''), style: { width: Math.max(2, 140 * (v / (max || 1))) + 'px' } }), ' ', nf(v));

async function loadResults(examId, force) {
  let d;
  if (force) {
    d = await api('getResults', { examId });
    await DB.put('kv', d, 'results:' + examId);
  } else {
    d = await cached('results:' + examId, 'getResults', { examId });
  }
  RS.data = d; RS.analysis = null; return d;
}

App.views.results = function (root) {
  RS.school = ''; RS.schoolTouched = false;
  const S = App.state, exams = S.exams;
  if (!RS.examId || !examById(RS.examId)) RS.examId = (Settings.get('resExam', '') && examById(Settings.get('resExam', ''))) ? Settings.get('resExam', '') : (exams[0] ? exams[0].examId : '');
  const exSel = h('select', { id: 'rs-exam' }, exams.length ? exams.map(e => h('option', { value: e.examId }, `${e.name}${e.date ? ' · ' + e.date : ''}${e.personal && e.owner !== S.user.username ? ' · ' + (e.ownerName || e.owner) : ''}`)) : h('option', { value: '' }, '(sınav yok)'));
  const body = h('div');
  root.append(h('div', { class: 'row between' }, h('h1', null, 'Sonuçlar'), h('div', { class: 'row' }, exSel, h('button', { class: 'btn', onclick: () => load(true) }, '↻ Yenile'))), body);
  if (RS.examId) exSel.value = RS.examId;
  exSel.addEventListener('change', () => { RS.examId = exSel.value; Settings.set('resExam', RS.examId); RS.q = RS.school = RS.cls = RS.topN = ''; RS.schoolTouched = false; load(false); });

  async function load(force) {
    clear(body); if (!RS.examId) { body.append(h('div', { class: 'empty card' }, 'Henüz sınav yok.')); return; }
    body.append(h('div', { class: 'card muted' }, 'Sonuçlar hesaplanıyor…'));
    try { await loadResults(RS.examId, !!force); } catch (e) { clear(body).append(h('div', { class: 'alert bad' }, e.message)); return; }
    render();
  }

  function render() {
    const D = RS.data; clear(body);
    if (!D.rows.length && !D.schools.length) { body.append(h('div', { class: 'empty card' }, 'Bu sınav için henüz sonuç yok. "Okut" ile form okutup kuyruğu gönderin.
