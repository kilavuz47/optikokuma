/* veli.js — öğrenci / veli sorgulama sayfası (#/ogrenci ya da okula özel #/ogrenci/<okulKodu>). Giriş gerekmez.
 * Akış: okul (il → ilçe → okul) → sınıf → okul numarası (+ okul veli kodu verdiyse) → "sorgulamaya açık" denemelerin sonucu.
 * Gizlilik: okul numarası ve veli kodu cihazda saklanmaz; yalnızca il/ilçe/okul seçimi hatırlanır. Sonuç 10 dakika sonra kendiliğinden kapanır. */
'use strict';

App.renderPortal = function () {
  const app = clear($('#app'));
  let hashCode = ''; try { hashCode = decodeURIComponent((location.hash.match(/^#\/ogrenci\/([^/?#]+)/) || [])[1] || ''); } catch (e) { }
  /* Veliye giden WhatsApp mesajındaki bağlantı: #/ogrenci/<okulKodu>?n=<okul no>&s=<sınıf> → sınıf ve numara hazır gelir, yalnızca veli kodu yazılır.
   * Veli kodu bağlantıya KONMAZ (bağlantılar iletilir/önizlenir); kod mesajın metninde durur. */
  const pre = (() => {
    try {
      const q = new URLSearchParams(location.hash.split('?')[1] || ''), n = (q.get('n') || '').trim();
      return { n: /^[0-9A-Za-z]{1,20}$/.test(n) ? n : '', s: (q.get('s') || '').trim().slice(0, 20), e: (q.get('e') || '').trim().slice(0, 30) };
    } catch (e) { return { n: '', s: '', e: '' }; }
  })();
  const S = { places: null, schools: [], school: null, classes: [], needCode: !!pre.n, data: null, sel: 0, timer: null, gen: 0 };
  const root = h('div', { class: 'pt' });
  app.append(h('div', { class: 'pt-install' }, Install.card()), root);

  const f = (v, d) => (v == null || v === '' || isNaN(v)) ? '—' : nf(v, d == null ? 2 : d);
  const fd = (d) => /^\d{4}-\d{2}-\d{2}/.test(String(d || '')) ? String(d).slice(8, 10) + '.' + String(d).slice(5, 7) + '.' + String(d).slice(0, 4) : String(d || '');
  const rk = (a) => a && a[0] ? (a[1] ? a[0] + ' / ' + a[1] : String(a[0])) : '—';
  const field = (label, input, hint) => h('div', { class: 'field' }, h('label', null, label), input, hint ? h('span', { class: 'small muted' }, hint) : null);
  const back = () => h('a', { href: '#', id: 'pt-back', class: 'noprint', onclick: e => { e.preventDefault(); stopTimer(); App.backToApp(); } }, App.state.user ? '← Uygulamaya dön' : '← Giriş sayfası');
  const stopTimer = () => { if (S.timer) { clearTimeout(S.timer); S.timer = null; } };
  const errText = (e) => isNetErr(e) ? 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.' : e.message;

  /* ============================== SORGULAMA FORMU ============================== */
  function drawForm(notice) {
    stopTimer(); S.data = null; S.school = null; S.classes = []; S.gen++; const gen = S.gen;
    clear(root);
    const err = h('div', { id: 'pt-err' });
    const il = h('select', { id: 'pt-il' }), ilce = h('select', { id: 'pt-ilce' }), okul = h('select', { id: 'pt-okul' }), sinif = h('select', { id: 'pt-sinif' });
    const duzey = h('select', { id: 'pt-duzey' }, h('option', { value: '' }, 'Tüm düzeyler'), DUZEYLER.map(d => h('option', { value: d }, d)));
    const ara = h('input', { type: 'search', id: 'pt-ara', placeholder: 'Okul adının bir bölümünü yazın', autocomplete: 'off' });
    const no = h('input', { type: 'text', id: 'pt-no', inputmode: 'numeric', autocomplete: 'off', maxlength: 20, placeholder: 'Örn: 125' });
    const kod = h('input', { type: 'text', id: 'pt-kod', inputmode: 'numeric', autocomplete: 'off', maxlength: 12, placeholder: 'Okulun verdiği veli kodu' });
    const kodField = field('Veli kodu', kod, 'Bu kod okulunuz tarafından verilir.'); kodField.hidden = !S.needCode;
    const hp = h('div', { class: 'hp', 'aria-hidden': 'true' }, h('label', null, 'Bu alanı boş bırakın'), h('input', { type: 'text', name: 'website', id: 'pt-website', tabindex: '-1', autocomplete: 'off' }));
    const btn = h('button', { class: 'btn primary', id: 'pt-send', style: { width: '100%', marginTop: '.8rem' } }, 'Sonuçlarımı göster');
    const info = h('div', { class: 'small muted', id: 'pt-info' });
    const schoolBox = h('div'), classBox = h('div');

    const showErr = (msg, kind) => clear(err).append(msg ? h('div', { class: 'alert ' + (kind || 'bad'), role: 'alert' }, msg) : '');

    /* ---- okul seçimi ---- */
    const fillOkul = () => {
      const d = duzey.value, q = trKeyLite(ara.value), list = S.schools.filter(s => (!d || s.tur === d) && (!q || trKeyLite(s.okulAdi).includes(q)));
      clear(okul).append(h('option', { value: '' }, S.schools.length ? (list.length ? 'Okulu seçin…' : '(eşleşen okul yok)') : '(önce il ve ilçe seçin)'), list.map(s => h('option', { value: s.okulKodu }, s.okulAdi + (s.tur ? ' · ' + s.tur : ''))));
      if (S.school && list.some(s => s.okulKodu === S.school.okulKodu)) okul.value = S.school.okulKodu;
    };
    const fillIlce = () => { const p = (S.places || []).find(x => x.il === il.value); clear(ilce).append(h('option', { value: '' }, 'İlçe seçin…'), (p ? p.ilceler : []).map(x => h('option', { value: x }, x))); S.schools = []; fillOkul(); };
    async function loadSchools() {
      S.schools = []; fillOkul(); info.textContent = '';
      if (!il.value || !ilce.value) return;
      try { S.schools = (await api('publicSchools', { il: il.value, ilce: ilce.value }, { noAuthRedirect: true })).schools || []; } catch (e) { showErr(errText(e)); }
      if (gen !== S.gen) return; fillOkul(); info.textContent = S.schools.length ? S.schools.length + ' okul listelendi' : 'Bu ilçede kayıtlı okul yok.';
    }
    async function loadClasses(code) {
      S.classes = []; S.school = null; clear(classBox); showErr('');
      if (!code) return;
      try {
        const d = await api('portalClasses', { okulKodu: code }, { noAuthRedirect: true }); if (gen !== S.gen) return;
        S.school = { okulKodu: code, okulAdi: d.okulAdi }; S.classes = d.siniflar || [];
        Settings.set('portalOkul', code);
      } catch (e) { if (gen !== S.gen) return; showErr(errText(e)); return; }
      drawClassBox();
    }
    function drawClassBox() {
      clear(classBox);
      if (!S.classes.length) { classBox.append(h('div', { class: 'alert info' }, 'Bu okulda henüz öğrenci listesi yüklenmemiş. Okulunuzla iletişime geçin.')); return; }
      clear(sinif).append(h('option', { value: '' }, 'Sınıfı seçin…'), S.classes.map(c => h('option', { value: c }, c)));
      classBox.append(h('div', { class: 'grid' }, field('Sınıf', sinif), field('Okul numarası', no)), kodField);
      if (pre.s) { const c = S.classes.find(x => trKeyLite(x) === trKeyLite(pre.s)); if (c) sinif.value = c; }
      if (pre.n) { no.value = pre.n; if (sinif.value) setTimeout(() => { try { kod.focus(); } catch (e) { } }, 0); }
    }

    il.addEventListener('change', () => { Settings.set('portalIl', il.value); Settings.set('portalIlce', ''); Settings.set('portalOkul', ''); S.school = null; clear(classBox); fillIlce(); });
    ilce.addEventListener('change', () => { Settings.set('portalIlce', ilce.value); S.school = null; clear(classBox); loadSchools(); });
    duzey.addEventListener('change', fillOkul); ara.addEventListener('input', fillOkul);
    okul.addEventListener('change', () => loadClasses(okul.value));
    [no, kod].forEach(x => x.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } }));

    /* ---- gönder ---- */
    btn.addEventListener('click', async () => {
      showErr('');
      if (!S.school) return showErr('Önce okulunuzu seçin.');
      if (!sinif.value) return showErr('Sınıfınızı seçin.');
      if (!no.value.trim()) return showErr('Okul numarasını yazın.');
      btn.disabled = true; const t = btn.textContent; btn.textContent = 'Sorgulanıyor…';
      try {
        const d = await api('portalLookup', { okulKodu: S.school.okulKodu, sinif: sinif.value, ogrNo: no.value.trim(), veliKodu: kod.value.trim(), website: $('#pt-website').value }, { noAuthRedirect: true });
        if (gen !== S.gen) return;
        S.data = d;
        const hitIdx = pre.e ? (d.exams || []).findIndex(x => String(x.examId) === String(pre.e)) : -1;
        S.sel = hitIdx >= 0 ? hitIdx : 0;
        if (pre.n || pre.s) { pre.n = pre.s = ''; try { history.replaceState(null, '', location.hash.split('?')[0]); } catch (e) { } }   // numara adres çubuğunda kalmasın
        drawResult(); return;
      } catch (e) {
        if (gen !== S.gen) return;
        if (e.code === 'VELIKODU') { S.needCode = true; kodField.hidden = false; showErr(e.message); kod.focus(); }
        else showErr(errText(e), e.code === 'THROTTLE' ? 'warn' : 'bad');
      }
      btn.disabled = false; btn.textContent = t;
    });

    /* ---- sayfa ---- */
    const head = [h('p', { style: { margin: 0 } }, back()), h('h1', null, 'Öğrenci / Veli Sorgulama'),
      h('p', { class: 'muted small center', style: { marginTop: 0 } }, 'Okulunuzu, sınıfınızı ve okul numaranızı seçerek deneme sınavı sonuçlarınıza ulaşabilirsiniz. Giriş gerekmez. ', h('a', { href: '#/kilavuz/veli-sorgu', id: 'pt-help', class: 'noprint' }, 'Nasıl kullanılır?'))];
    if (notice) head.push(h('div', { class: 'alert info', id: 'pt-notice' }, notice));
    const form = h('div', { class: 'card' }, h('h2', null, '1. Okulunuzu seçin'), schoolBox, h('h2', { style: { marginTop: '1rem' } }, '2. Sınıf ve okul numarası'), classBox, hp, err, btn,
      h('p', { class: 'small muted', style: { marginBottom: 0 } }, 'Yalnızca öğretmeniniz sonuçları "öğrenci/veli sorgulamasına açık" yaptığı denemeler görünür. Başkasının bilgilerine ulaşılamaz; adınız kısmen gizlenerek gösterilir. Okul numarası ve veli kodu bu cihazda saklanmaz.'));
    root.append(...head, form);
    window.scrollTo(0, 0);

    const schoolPicker = () => {
      clear(schoolBox).append(h('div', { class: 'grid' }, field('İl', il), field('İlçe', ilce), field('Okul düzeyi', duzey), field('Okul ara', ara)), field('Okul', okul), info);
      clear(il).append(h('option', { value: '' }, 'İl seçin…'), (S.places || []).map(p => h('option', { value: p.il }, p.il))); fillIlce();
    };

    /** Okula özel bağlantı (#/ogrenci/<okulKodu>): okul sabit, yalnızca sınıf ve numara istenir. */
    async function fixedSchool(code) {
      clear(schoolBox).append(h('div', { class: 'muted small' }, 'Okul yükleniyor…'));
      try {
        const d = await api('portalClasses', { okulKodu: code }, { noAuthRedirect: true }); if (gen !== S.gen) return;
        S.school = { okulKodu: code, okulAdi: d.okulAdi }; S.classes = d.siniflar || [];
        clear(schoolBox).append(h('div', { class: 'pt-school' }, h('strong', { id: 'pt-okuladi' }, d.okulAdi), ' ', h('a', { href: '#/ogrenci', id: 'pt-change' }, 'Okulu değiştir')));
        drawClassBox();
      } catch (e) {
        if (gen !== S.gen) return;
        if (e.code === 'NOURL') return needUrl();
        hashCode = ''; history.replaceState(null, '', '#/ogrenci'); showErr(isNetErr(e) ? errText(e) : 'Bu bağlantıdaki okul bulunamadı. Okulunuzu listeden seçin.', 'warn'); start();
      }
    }
    function needUrl() { clear(schoolBox); App.urlPrompt(schoolBox, () => { S.places = null; start(); }); clear(classBox); btn.hidden = true; }

    async function start() {
      btn.hidden = false;
      if (!getApiUrl()) return needUrl();
      if (hashCode) return fixedSchool(hashCode);
      clear(schoolBox).append(h('div', { class: 'muted small' }, 'Okullar yükleniyor…'));
      try { if (!S.places) S.places = (await api('publicSchools', {}, { noAuthRedirect: true })).iller || []; } catch (e) { if (gen !== S.gen) return; clear(schoolBox); if (e.code === 'NOURL') return needUrl(); showErr(errText(e)); return; }
      if (gen !== S.gen) return;
      if (!S.places.length) { clear(schoolBox).append(h('div', { class: 'alert warn' }, 'Sistemde henüz kayıtlı okul yok.')); btn.hidden = true; return; }
      schoolPicker();
      /* son seçimi geri yükle (yalnızca il / ilçe / okul) */
      const pi = Settings.get('portalIl', ''), pj = Settings.get('portalIlce', ''), po = Settings.get('portalOkul', '');
      if (pi && S.places.some(p => p.il === pi)) {
        il.value = pi; fillIlce();
        if (pj && ilce.querySelector('option[value="' + CSS.escape(pj) + '"]')) { ilce.value = pj; await loadSchools(); if (gen !== S.gen) return; if (po && S.schools.some(s => s.okulKodu === po)) { okul.value = po; await loadClasses(po); } }
      }
    }
    start();
  }
  /** Okul adı aramasında Türkçe harf / büyük-küçük harf farkını yok sayar */
  function trKeyLite(s) { return String(s || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/\s+/g, ' ').trim(); }

  /* ============================== SONUÇ EKRANI ============================== */
  function stat(label, value, kind) { return h('div', { class: 'pt-stat ' + (kind || '') }, h('div', { class: 'v' }, String(value)), h('div', { class: 'l' }, label)); }

  /* ---- SVG 1: Sınavlar Arası Gelişim Çizgi Grafiği (Net & Puan) ---- */
  function svgTrendChart(exams) {
    const list = exams.slice().reverse();
    if (list.length < 2) return null;
    const W = 560, H = 190, padL = 38, padR = 24, padT = 26, padB = 42;
    const vals = list.map(e => Number(e.net) || 0);
    const minV = Math.min(0, Math.floor(Math.min(...vals) - 2));
    const maxV = Math.max(10, Math.ceil(Math.max(...vals) + 4));
    const xOf = i => padL + (i / (list.length - 1)) * (W - padL - padR);
    const yOf = v => padT + (1 - (v - minV) / (maxV - minV || 1)) * (H - padT - padB);
    const pts = list.map((e, i) => `${xOf(i).toFixed(1)},${yOf(Number(e.net) || 0).toFixed(1)}`).join(' ');
    const area = `${padL},${H - padB} ${pts} ${xOf(list.length - 1).toFixed(1)},${H - padB}`;

    const ns = 'http://www.w3.org/2000/svg';
    const el = (t, a, txt) => { const n = document.createElementNS(ns, t); for (const k in a) n.setAttribute(k, a[k]); if (txt != null) n.textContent = txt; return n; };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, style: 'width:100%;max-width:620px;height:auto;display:block;margin:.4rem auto 0;' });

    for (let g = 0; g <= 4; g++) {
      const v = minV + (g / 4) * (maxV - minV), y = yOf(v);
      svg.append(el('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: '#e2e8f0', 'stroke-width': 1 }));
      svg.append(el('text', { x: padL - 6, y: y + 4, 'text-anchor': 'end', fill: '#64748b', 'font-size': 10 }, Math.round(v)));
    }
    svg.append(el('polygon', { points: area, fill: 'rgba(15, 76, 129, 0.10)' }));
    svg.append(el('polyline', { points: pts, fill: 'none', stroke: '#0f4c81', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    list.forEach((e, i) => {
      const x = xOf(i), y = yOf(Number(e.net) || 0);
      svg.append(el('circle', { cx: x, cy: y, r: 4.5, fill: '#0f4c81', stroke: '#fff', 'stroke-width': 1.5 }));
      svg.append(el('text', { x, y: y - 9, 'text-anchor': 'middle', fill: '#0f172a', 'font-size': 10, 'font-weight': 'bold' }, f(e.net, 1)));
      const shortName = String(e.name || '').length > 13 ? String(e.name).slice(0, 12) + '…' : e.name;
      svg.append(el('text', { x, y: H - padB + 15, 'text-anchor': 'middle', fill: '#475569', 'font-size': 9.5 }, shortName));
      if (e.puan != null) svg.append(el('text', { x, y: H - padB + 28, 'text-anchor': 'middle', fill: '#0f4c81', 'font-size': 9 }, f(e.puan, 1) + ' p'));
    });
    return svg;
  }

  /* ---- SVG 2: Örümcek Ağı (Radar) Grafiği (Öğrenci vs Okul/Genel Ort.) ---- */
  function svgRadarChart(sections) {
    const secs = (sections || []).filter(s => s.count > 0);
    if (secs.length < 3) return null;
    const W = 380, H = 290, cx = W / 2, cy = H / 2 + 4, R = 95, n = secs.length;
    const ns = 'http://www.w3.org/2000/svg';
    const el = (t, a, txt) => { const n0 = document.createElementNS(ns, t); for (const k in a) n0.setAttribute(k, a[k]); if (txt != null) n0.textContent = txt; return n0; };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, style: 'width:100%;max-width:400px;height:auto;display:block;margin:.2rem auto;' });
    const pt = (i, pct) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n, r = (Math.max(0, Math.min(100, pct)) / 100) * R;
      return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
    };

    [25, 50, 75, 100].forEach(lv => {
      const p = secs.map((_, i) => pt(i, lv).map(v => v.toFixed(1)).join(',')).join(' ');
      svg.append(el('polygon', { points: p, fill: 'none', stroke: '#cbd5e1', 'stroke-width': lv === 100 ? 1.2 : 0.8, 'stroke-dasharray': lv < 100 ? '3,3' : '' }));
      svg.append(el('text', { x: cx + 4, y: cy - (lv / 100) * R + 3, fill: '#94a3b8', 'font-size': 8.5 }, '%' + lv));
    });

    secs.forEach((s, i) => {
      const [x2, y2] = pt(i, 100), [lx, ly] = pt(i, 122);
      svg.append(el('line', { x1: cx, y1: cy, x2: x2.toFixed(1), y2: y2.toFixed(1), stroke: '#e2e8f0', 'stroke-width': 1 }));
      const label = s.name.length > 14 ? s.name.slice(0, 13) + '…' : s.name;
      const anchor = lx < cx - 12 ? 'end' : lx > cx + 12 ? 'start' : 'middle';
      svg.append(el('text', { x: lx.toFixed(1), y: (ly + 3).toFixed(1), 'text-anchor': anchor, fill: '#334155', 'font-size': 10, 'font-weight': '600' }, label));
    });

    const hasOrt = secs.some(s => s.okulOrt != null || s.genelOrt != null);
    if (hasOrt) {
      const ortPts = secs.map((s, i) => {
        const v = s.okulOrt != null ? s.okulOrt : (s.genelOrt != null ? s.genelOrt : 0);
        return pt(i, (v / s.count) * 100).map(x => x.toFixed(1)).join(',');
      }).join(' ');
      svg.append(el('polygon', { points: ortPts, fill: 'rgba(245, 158, 11, 0.14)', stroke: '#d97706', 'stroke-width': 1.8, 'stroke-dasharray': '4,3' }));
    }

    const mePts = secs.map((s, i) => pt(i, ((Number(s.net) || 0) / s.count) * 100).map(x => x.toFixed(1)).join(',')).join(' ');
    svg.append(el('polygon', { points: mePts, fill: 'rgba(15, 76, 129, 0.24)', stroke: '#0f4c81', 'stroke-width': 2.2 }));
    secs.forEach((s, i) => {
      const [x, y] = pt(i, ((Number(s.net) || 0) / s.count) * 100);
      svg.append(el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 3.5, fill: '#0f4c81' }));
    });
    return h('div', null, svg,
      h('div', { class: 'small muted center', style: { marginTop: '.2rem' } },
        h('span', { style: { color: '#0f4c81', fontWeight: 700 } }, '■ Öğrenci Başarı %'),
        hasOrt ? [' · ', h('span', { style: { color: '#d97706', fontWeight: 700 } }, '┄ Okul / Genel Ort. %')] : null
      ));
  }

  /* ---- Sınavlar Arası Ders Kıyaslama Matrisi ---- */
  function matrixCard(exams) {
    const chrono = exams.slice().reverse();
    if (chrono.length < 2) return null;
    const dersMap = {};
    chrono.forEach(ex => (ex.sections || []).forEach(s => { const k = trKeyLite(s.name); if (!dersMap[k]) dersMap[k] = s.name; }));
    const dersler = Object.keys(dersMap);
    if (!dersler.length) return null;
    return h('div', { class: 'card noprint' },
      h('h3', { style: { marginTop: 0 } }, 'Sınavlar Arası Ders Kıyaslaması (Net)'),
      h('div', { class: 'tablewrap' },
        h('table', { class: 'tbl' },
          h('thead', null, h('tr', null,
            h('th', null, 'Ders'),
            ...chrono.map(ex => h('th', { class: 'right' }, ex.name.length > 14 ? ex.name.slice(0, 13) + '…' : ex.name)),
            h('th', { class: 'right' }, 'Fark')
          )),
          h('tbody', null, dersler.map(dk => {
            const vals = chrono.map(ex => {
              const hit = (ex.sections || []).find(s => trKeyLite(s.name) === dk);
              return hit ? Number(hit.net) : null;
            });
            const nonNull = vals.filter(v => v != null);
            const fark = nonNull.length > 1 ? Math.round((nonNull[nonNull.length - 1] - nonNull[0]) * 100) / 100 : null;
            return h('tr', null,
              h('td', null, h('b', null, dersMap[dk])),
              ...vals.map(v => h('td', { class: 'right' }, v == null ? '—' : f(v))),
              h('td', { class: 'right' }, fark == null ? '—' : h('span', { class: 'pill ' + (fark >= 0.5 ? 'ok' : fark <= -0.5 ? 'bad' : '') }, (fark > 0 ? '+' : '') + f(fark)))
            );
          }))
        )
      )
    );
  }

  function gelisimCard(g, exams) {
    if (!g || !g.sinavSayisi) return null;
    const diffTxt = (v) => v == null ? '—' : (v > 0 ? '+' + f(v) : f(v));
    const diffKind = (v) => v == null ? '' : (v > 0.4 ? 'ok' : v < -0.4 ? 'bad' : '');
    const wrap = h('div', { class: 'card noprint', id: 'pt-gelisim' },
      h('h3', { style: { marginTop: 0 } }, 'Genel Gelişim ve Ders Analizi'),
      h('div', { class: 'pt-stats' },
        stat('Toplam Sınav', g.sinavSayisi, 'brand'),
        stat('Ort. Net', f(g.ortNet)),
        g.ortPuan != null ? stat('Ort. Puan', f(g.ortPuan)) : null,
        g.netFark != null ? stat('Net Değişimi', diffTxt(g.netFark), diffKind(g.netFark)) : null,
        g.puanFark != null ? stat('Puan Değişimi', diffTxt(g.puanFark), diffKind(g.puanFark)) : null
      ),
      svgTrendChart(exams)
    );
    if (g.dusenDersler && g.dusenDersler.length) {
      wrap.append(h('div', { class: 'alert bad', style: { marginTop: '.6rem' } },
        h('b', null, 'Dikkat (Düşüş Gösteren Dersler): '),
        g.dusenDersler.map(x => `${x.name} (${diffTxt(x.fark)} net)`).join(' · ')
      ));
    }
    if (g.yukselenDersler && g.yukselenDersler.length) {
      wrap.append(h('div', { class: 'alert ok', style: { marginTop: '.4rem' } },
        h('b', null, 'Gelişim (Yükselen Dersler): '),
        g.yukselenDersler.map(x => `${x.name} (${diffTxt(x.fark)} net)`).join(' · ')
      ));
    }
    return wrap;
  }

  function drawResult() {
    clear(root); window.scrollTo(0, 0);
    stopTimer(); S.timer = setTimeout(() => { if (document.body.contains(root) && S.data) drawForm('Güvenliğiniz için oturum süresi doldu; sonuçlar ekrandan kaldırıldı. Yeniden sorgulayabilirsiniz.'); }, 10 * 60 * 1000);
    const d = S.data, o = d.ogrenci, exams = d.exams || [];
    const top = h('div', { class: 'card pt-who' },
      h('div', null, h('h2', { id: 'pt-name', style: { margin: 0 } }, o.ad || 'Öğrenci'), h('div', { class: 'muted small', id: 'pt-meta' }, `${o.okulAdi} · ${o.sinif} · No: ${o.ogrNo}`)),
      h('div', { class: 'noprint pt-actions' }, h('button', { class: 'btn primary sm', id: 'pt-print', onclick: doPrint }, '🖨 Seçili Karneyi Yazdır'), h('button', { class: 'btn sm', id: 'pt-newq', onclick: () => { S.needCode = false; drawForm(); } }, 'Başka sorgu')));
    root.append(h('p', { style: { margin: 0 } }, back()), top);

    if (!exams.length) {
      root.append(h('div', { class: 'alert info', id: 'pt-empty' }, 'Bu öğrenci için sorgulamaya açılmış bir deneme sonucu bulunamadı. Öğretmeniniz sonuçları yayımladığında burada görünecek.'));
      return;
    }

    if (d.gelisim) root.append(gelisimCard(d.gelisim, exams));
    root.append(matrixCard(exams));

    const detail = h('div', { id: 'pt-detail' });
    const rows = h('tbody');
    const paint = () => {
      clear(rows).append(...exams.map((ex, i) => h('tr', { class: 'pt-row' + (i === S.sel ? ' sel' : ''), 'data-i': i, tabindex: 0, role: 'button', onclick: () => pick(i), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(i); } } },
        h('td', null, h('b', null, ex.name), ex.external ? h('span', { class: 'pill', style: { marginLeft: '.35rem', fontSize: '.72rem' } }, ex.kaynak || 'Dış Sınav') : null),
        h('td', { class: 'nowrap' }, fd(ex.date)),
        h('td', { class: 'right' }, h('b', null, f(ex.net))),
        h('td', { class: 'right' }, f(ex.puan)),
        h('td', { class: 'right nowrap' }, rk(ex.sira.sinif)),
        h('td', { class: 'right nowrap' }, rk(ex.sira.okul)),
        h('td', { class: 'right nowrap' }, rk(ex.sira.ilce)),
        h('td', { class: 'right nowrap' }, rk(ex.sira.genel)),
        h('td', { class: 'right nowrap' }, ex.sira.pct != null ? '%' + f(ex.sira.pct, 2) : '—'),
        h('td', { class: 'right' }, h('button', { class: 'btn sm' + (i === S.sel ? ' primary' : ''), type: 'button', onclick: ev => { ev.stopPropagation(); pick(i); detail.scrollIntoView({ behavior: 'smooth' }); } }, i === S.sel ? 'Açık' : 'Karne'))
      )));
    };
    const pick = (i) => { S.sel = i; paint(); drawDetail(); };
    paint();
    root.append(h('div', { class: 'card noprint' },
      h('h3', { style: { marginTop: 0 } }, 'Tüm Denemelerim — Karne Seçimi'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'tbl pt-trend', id: 'pt-trend' },
        h('thead', null, h('tr', null,
          h('th', null, 'Deneme'), h('th', null, 'Tarih'), h('th', { class: 'right' }, 'Net'), h('th', { class: 'right' }, 'Puan'),
          h('th', { class: 'right' }, 'Sınıf'), h('th', { class: 'right' }, 'Okul'), h('th', { class: 'right' }, 'İlçe'), h('th', { class: 'right' }, 'Genel'), h('th', { class: 'right' }, '% Dilim'), h('th', null, '')
        )), rows)),
      h('p', { class: 'small muted', style: { marginBottom: 0 } }, 'Ayrıntılı karne, örümcek grafiği ve çalışma planını görmek için istediğiniz denemenin “Karne” düğmesine dokunun.')));

    root.append(detail);
    function drawDetail() { clear(detail).append(examView(exams[S.sel])); }
    drawDetail();
  }

  function examView(ex) {
    const total = ex.sections.reduce((a, s) => a + s.count, 0) || 1, hasPuan = ex.puan != null && !isNaN(ex.puan);
    const wrap = h('div', { class: 'pt-exam', id: 'pt-exam' });
    const subMeta = [fd(ex.date), ex.booklet ? 'Kitapçık ' + ex.booklet : '', ex.external ? (ex.kaynak || 'Dış Sınav') : ''].filter(Boolean).join(' · ');
    wrap.append(h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('div', null, h('h2', { style: { margin: 0 }, id: 'pt-exname' }, ex.name + ' — Sınav Karnesi'), h('div', { class: 'muted small' }, subMeta)),
        h('button', { class: 'btn sm noprint', onclick: doPrint }, '🖨 Bu Karneyi Yazdır')
      ),
      h('div', { class: 'pt-stats' }, stat('Doğru', ex.D, 'ok'), stat('Yanlış', ex.Y, 'bad'), stat('Boş', ex.B), stat('Net', f(ex.net), 'brand'), hasPuan ? stat(ex.puanAdi || 'Puan', f(ex.puan), 'brand') : null)));

    /* sıralama: Sınıf, Okul, İlçe, İl, Genel, Yüzdelik Dilim */
    const S6 = [
      ['Sınıf', ex.sira.sinif], ['Okul', ex.sira.okul], ['İlçe', ex.sira.ilce],
      ['İl', ex.sira.il], ['Sınav Geneli', ex.sira.genel],
      ['Yüzdelik Dilim', ex.sira.pct != null ? ['%' + f(ex.sira.pct, 2), null] : null]
    ];
    wrap.append(h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Derece ve Sıralamalar'),
      h('div', { class: 'pt-ranks' }, S6.map(([l, a]) => h('div', { class: 'pt-rank' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, a && a[0] ? h('span', null, h('b', null, a[0]), a[1] ? ' / ' + a[1] : '') : '—')))),
      h('p', { class: 'small muted', style: { marginBottom: 0 } }, 'İlçe, İl ve Sınav Geneli dereceleri yayınevi veya ortak sınav verisinde mevcutsa gösterilir.')));

    /* Örümcek Ağı (Radar) Grafiği */
    const radar = svgRadarChart(ex.sections);
    if (radar) {
      wrap.append(h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Ders Başarı Profili (Örümcek Grafiği)'), radar));
    }

    /* karşılaştırma */
    const o = ex.ort, bar = (v, kind) => h('div', { class: 'pt-bar' }, h('i', { class: kind || '', style: { width: Math.max(0, Math.min(100, (v || 0) / total * 100)) + '%' } }));
    const cmp = [['Siz', ex.net, hasPuan ? ex.puan : null, 'me'], ['Sınıf ortalaması' + (o.sinifN ? ' (' + o.sinifN + ' öğrenci)' : ''), o.sinifNet, o.sinifPuan, ''], ['Okul ortalaması', o.okulNet, o.okulPuan, ''], ['Sınav geneli ortalama', o.genelNet, o.genelPuan, '']];
    wrap.append(h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Ortalamalarla Karşılaştırma'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, ''), h('th', { class: 'right' }, 'Net'), hasPuan ? h('th', { class: 'right' }, ex.puanAdi || 'Puan') : null)),
        h('tbody', null, cmp.map(([l, n, p, k]) => h('tr', { class: k === 'me' ? 'pt-me' : '' }, h('td', null, l), h('td', { class: 'pt-barcell' }, n == null ? '' : bar(n, k)), h('td', { class: 'right' }, f(n)), hasPuan ? h('td', { class: 'right' }, f(p)) : null))))),
      !ex.external && o.sinifNet == null ? h('p', { class: 'small muted', style: { marginBottom: 0 } }, 'Sınıfta sınava giren öğrenci sayısı 3\'ten az olduğu için sınıf ortalaması gösterilmez.') : null));

    /* ders ders */
    wrap.append(h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Ders Ders Sonuçlar'), h('div', { class: 'tablewrap' }, h('table', { class: 'tbl', id: 'pt-sections' },
      h('thead', null, h('tr', null, h('th', null, 'Ders'), h('th', { class: 'right c-soru' }, 'Soru'), h('th', { class: 'right' }, 'D'), h('th', { class: 'right' }, 'Y'), h('th', { class: 'right' }, 'B'), h('th', { class: 'right' }, 'Net'), h('th', { class: 'right' }, 'Başarı %'), h('th', { class: 'right' }, 'Okul ort.'), h('th', { class: 'right' }, 'Genel ort.'))),
      h('tbody', null, ex.sections.map(s => h('tr', null, h('td', null, s.name), h('td', { class: 'right c-soru' }, s.count || '—'), h('td', { class: 'right' }, s.D), h('td', { class: 'right' }, s.Y), h('td', { class: 'right' }, s.B), h('td', { class: 'right' }, h('b', null, f(s.net))), h('td', { class: 'right' }, s.count ? '%' + f(Math.max(0, (s.net / s.count) * 100), 1) : '—'), h('td', { class: 'right muted' }, f(s.okulOrt)), h('td', { class: 'right muted' }, f(s.genelOrt)))),
        h('tr', { class: 'pt-total' }, h('td', null, 'Toplam'), h('td', { class: 'right c-soru' }, total), h('td', { class: 'right' }, ex.D), h('td', { class: 'right' }, ex.Y), h('td', { class: 'right' }, ex.B), h('td', { class: 'right' }, h('b', null, f(ex.net))), h('td', { class: 'right' }, '%' + f(Math.max(0, (ex.net / total) * 100), 1)), h('td'), h('td')))))));

    /* öncelikli çalışma / eylem planı */
    if (ex.eylemPlani && ex.eylemPlani.length) {
      wrap.append(h('div', { class: 'card' }, h('h3', { style: { marginTop: 0 } }, 'Öncelikli Çalışma Planı'),
        h('div', { class: 'tablewrap' }, h('table', { class: 'tbl' },
          h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Ders'), h('th', null, 'Konu / Kazanım'), h('th', null, 'Öneri'))),
          h('tbody', null, ex.eylemPlani.map(ep => h('tr', null, h('td', null, ep.oncelik), h('td', null, h('b', null, ep.ders)), h('td', null, ep.konu), h('td', { class: 'small' }, ep.detay))))
        ))));
    }

    /* cevaplar */
    if (ex.answers) wrap.append(answerCard(ex));
    return wrap;
  }

  function answerCard(ex) {
    const a = String(ex.answers || ''), k = ex.key == null ? null : String(ex.key), card = h('div', { class: 'card', id: 'pt-answers' });
    card.append(h('h3', { style: { marginTop: 0 } }, k == null ? 'İşaretledikleriniz' : 'Cevaplarınız ve doğru cevaplar'));
    if (k == null) card.append(h('p', { class: 'small muted' }, 'Bu denemede cevap anahtarı yayımlanmıyor; yalnızca işaretlediğiniz şıklar listelenir.'));
    else card.append(h('div', { class: 'pt-legend small' }, h('span', { class: 'qc ok' }, 'Doğru'), h('span', { class: 'qc bad' }, 'Yanlış'), h('span', { class: 'qc blank' }, 'Boş'), h('span', { class: 'qc skip' }, 'Hesaba katılmadı / iptal')));
    let q = 0;
    ex.sections.forEach(s => {
      const g = h('div', { class: 'qgrid' });
      for (let i = 0; i < s.count; i++, q++) {
        const ans = a.charAt(q) || '-', key = k == null ? null : (k.charAt(q) || '.'), multi = ans === '*', blank = ans === '-' || (multi && !ex.multiIsWrong);
        let cls = 'qc', sub = '';
        if (key == null) { if (blank) cls += ' blank'; }
        else if (key === '.') cls += ' skip';
        else if (key === '*') { cls += ' ok'; sub = 'iptal'; }
        else if (blank) { cls += ' blank'; sub = 'Doğru: ' + key; }
        else if (ans === key) cls += ' ok';
        else { cls += ' bad'; sub = 'Doğru: ' + key; }
        const shown = ans === '-' ? '–' : multi ? '×' : ans;
        g.append(h('div', { class: cls, title: `${q + 1}. soru` + (multi ? ' — birden fazla işaret' : '') }, h('span', { class: 'n' }, q + 1), h('b', null, shown), sub ? h('i', null, sub) : null));
      }
      card.append(h('div', { class: 'pt-sec' }, s.name), g);
    });
    return card;
  }

  function doPrint() {
    document.body.classList.add('pt-printing');
    const done = () => { document.body.classList.remove('pt-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done); window.print();
  }

  drawForm();
};
