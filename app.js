// ---------- Speicher: an EINER Stelle, damit er später austauschbar ist ----------
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  },
};

// ---------- Regeln (in den Einstellungen änderbar) ----------
// Einstufungen nach ArbZG. "reise" = passive Reisezeit, keine Arbeitszeit im Sinne des ArbZG.
const CLASSES = {
  arbeit: 'Arbeitszeit',
  reise: 'Reisezeit',
  pause: 'Ruhepause',
  ruhe: 'Ruhezeit',
};
const DEFAULT_RULES = {
  normalH: 8,        // § 3 Satz 1 ArbZG
  maxH: 10,          // § 3 Satz 2 ArbZG
  restH: 11,         // § 5 Abs. 1 ArbZG
  pause6: 30,        // § 4: mehr als 6 h Arbeit
  pause9: 45,        // § 4: mehr als 9 h Arbeit
  pauseBlock: 15,    // § 4: Pausenabschnitte mindestens 15 min
  travelBreaksRest: true, // vorsichtig: passive Reise unterbricht die Ruhezeit
  activities: [
    ['produktion', 'Produktion / Dreh', 'arbeit'],
    ['aufbau', 'Auf- und Abbau', 'arbeit'],
    ['data', 'Data Saving', 'arbeit'],
    ['transport', 'Equipment-Transport', 'arbeit'],
    ['fahren', 'Auto selbst fahren', 'arbeit'],
    ['buero', 'Büro / Vorbereitung', 'arbeit'],
    ['reisearbeit', 'Reise mit Arbeitsauftrag', 'arbeit'],
    ['flug', 'Flug als Passagier', 'reise'],
    ['bahn', 'Bahn als Passagier', 'reise'],
    ['mitfahrt', 'Mitfahrt (Auto, Taxi)', 'reise'],
    ['warten', 'Warten (Flughafen, Bahnhof)', 'reise'],
    ['pause', 'Pause', 'pause'],
    ['hotel', 'Übernachtung / Feierabend', 'ruhe'],
    ['sonst-arbeit', 'Sonstiges (Arbeitszeit)', 'arbeit'],
    ['sonst-reise', 'Sonstiges (Reisezeit)', 'reise'],
  ].map(([id, name, cls]) => ({ id, name, cls })),
};
// "Sonstiges" ist immer da (auch bei früher gespeicherten Regeln) und nicht änderbar
const FIXED = ['sonst-arbeit', 'sonst-reise'];
const rules = () => {
  const R = { ...DEFAULT_RULES, ...store.get('rules', {}) };
  R.activities = [...R.activities.filter((a) => !FIXED.includes(a.id)),
    ...FIXED.map((id) => DEFAULT_RULES.activities.find((a) => a.id === id))];
  return R;
};
const plans = () => store.get('plans', []);
const savePlans = (p) => store.set('plans', p);

// ---------- Hilfen ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
// Eigener Bestätigungsdialog (confirm() ist in manchen Ansichten gesperrt)
const ask = (text, ok = 'Löschen') => new Promise((done) => {
  const dlg = $('ask');
  dlg.querySelector('p').textContent = text;
  dlg.querySelector('[value="ok"]').textContent = ok;
  dlg.onclose = () => done(dlg.returnValue === 'ok');
  dlg.returnValue = '';
  dlg.showModal();
});
const inFrame = window.self !== window.top;
const toMin = (t) => (/^\d\d:\d\d$/.test(t || '') ? +t.slice(0, 2) * 60 + +t.slice(3) : null);
const hhmm = (m) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;
const dur = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
const dayNo = (iso) => { const [y, mo, d] = iso.split('-').map(Number); return Math.round(Date.UTC(y, mo - 1, d) / 864e5); };
const isoOf = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const today = () => { const d = new Date(); return isoOf(Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5)); };
const deDate = (iso, opts = { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }) =>
  iso ? new Date(iso + 'T12:00').toLocaleDateString('de-DE', opts) : '–';

// Bundesweite Feiertage (Länder-Feiertage nicht enthalten)
function holidays(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = dayNo(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  const fixed = { '01-01': 'Neujahr', '05-01': 'Tag der Arbeit', '10-03': 'Tag der Deutschen Einheit', '12-25': '1. Weihnachtstag', '12-26': '2. Weihnachtstag' };
  const out = {};
  for (const [md, n] of Object.entries(fixed)) out[`${year}-${md}`] = n;
  for (const [off, n] of [[-2, 'Karfreitag'], [1, 'Ostermontag'], [39, 'Christi Himmelfahrt'], [50, 'Pfingstmontag']]) out[isoOf(easter + off)] = n;
  return out;
}

// ---------- Prüfung nach ArbZG ----------
function analyze(plan, R = rules()) {
  const actOf = (id) => R.activities.find((a) => a.id === id);
  const days = [...plan.days].map((d, idx) => ({ ...d, idx })).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const issues = [];
  const add = (level, text, law = '') => issues.push({ level, text, law });
  let hasOvernight = false;

  const out = days.map((d, pos) => {
    const label = `Tag ${pos + 1} (${deDate(d.date, { day: '2-digit', month: '2-digit' })})`;
    const base = d.date ? dayNo(d.date) * 1440 : 0;
    const rows = d.rows.map((r, i) => {
      const s0 = toMin(r.start), e0 = toMin(r.end), act = actOf(r.act);
      if (s0 === null || e0 === null) return null;
      const s = base + s0, e = base + e0 + (e0 <= s0 ? 1440 : 0); // Ende vor Beginn = über Mitternacht
      return { ...r, nr: i + 1, s, e, len: e - s, cls: act?.cls || null };
    }).filter(Boolean);
    d.rows.forEach((r, i) => { if (!actOf(r.act)) add('warn', `${label}, Zeile ${i + 1}: Tätigkeit fehlt.`); });

    const sorted = [...rows].sort((a, b) => a.s - b.s);
    const sum = { arbeit: 0, reise: 0, pause: 0, ruhe: 0 };
    sorted.forEach((r) => { if (r.cls) sum[r.cls] += r.len; });
    if (sum.ruhe) hasOvernight = true;

    for (let i = 1; i < sorted.length; i++) {
      const p = sorted[i - 1], c = sorted[i];
      if (c.s < p.e) add('error', `${label}: Zeile ${p.nr} und ${c.nr} überschneiden sich.`);
      else if (c.s > p.e) add('info', `${label}: ${hhmm(p.e)}–${hhmm(c.s)} ist nicht erfasst.`);
    }

    // shortcut: Prüfung je Planungstag statt im 24-h-Zeitraum ab Arbeitsbeginn; die Ruhezeit-Prüfung fängt die meisten Fälle ab.
    if (sum.arbeit > R.maxH * 60)
      add('hotel', `${label}: ${dur(sum.arbeit)} Arbeitszeit, zulässig sind höchstens ${R.maxH} h.`, '§ 3 ArbZG');
    else if (sum.arbeit > R.normalH * 60)
      add('warn', `${label}: ${dur(sum.arbeit)} Arbeitszeit. Über ${R.normalH} h nur zulässig, wenn innerhalb von 6 Monaten im Durchschnitt ${R.normalH} h pro Werktag nicht überschritten werden.`, '§ 3 ArbZG');

    const need = sum.arbeit > 9 * 60 ? R.pause9 : sum.arbeit > 6 * 60 ? R.pause6 : 0;
    const counted = sorted.filter((r) => r.cls === 'pause' && r.len >= R.pauseBlock).reduce((t, r) => t + r.len, 0);
    if (counted < need) add('error', `${label}: ${counted} min Ruhepause, nötig sind mindestens ${need} min (nur Abschnitte ab ${R.pauseBlock} min zählen).`, '§ 4 ArbZG');
    let run = 0, tooLong = false;
    for (const r of sorted) {
      if (r.cls === 'arbeit') run += r.len;
      if ((r.cls === 'pause' && r.len >= R.pauseBlock) || r.cls === 'ruhe') run = 0;
      if (run > 360) tooLong = true;
    }
    if (tooLong) add('error', `${label}: Mehr als 6 h Arbeit am Stück ohne Ruhepause.`, '§ 4 ArbZG');

    const night = sorted.some((r) => r.cls === 'arbeit' && [-1, 0].some((k) => {
      const ns = base + k * 1440 + 23 * 60, ne = ns + 7 * 60;
      return Math.min(r.e, ne) > Math.max(r.s, ns);
    }));
    if (night) add('warn', `${label}: Arbeit in der Nachtzeit (23–6 Uhr). Bei mehr als 2 h gelten die Regeln für Nachtarbeit.`, '§ 2, § 6 ArbZG');
    if (d.date && sum.arbeit) {
      const hol = holidays(+d.date.slice(0, 4))[d.date];
      const sun = new Date(d.date + 'T12:00').getDay() === 0;
      if (hol || sun) add('warn', `${label}: ${hol || 'Sonntag'}. Beschäftigung nur mit Ausnahme, Ersatzruhetag nötig.`, '§§ 9–11 ArbZG');
    }

    const busy = sorted.filter((r) => r.cls === 'arbeit' || (R.travelBreaksRest && r.cls === 'reise'));
    return {
      ...d, label, rows, sum, einsatz: sum.arbeit + sum.reise + sum.pause,
      firstBusy: busy.length ? Math.min(...busy.map((r) => r.s)) : null,
      lastBusy: busy.length ? Math.max(...busy.map((r) => r.e)) : null,
    };
  });

  for (let i = 1; i < out.length; i++) {
    const p = out[i - 1], c = out[i];
    if (p.lastBusy === null || c.firstBusy === null) continue;
    const rest = c.firstBusy - p.lastBusy;
    if (rest < R.restH * 60)
      add('hotel', `Ruhezeit zwischen ${p.label} und ${c.label}: nur ${dur(Math.max(rest, 0))}, nötig sind ${R.restH} h. Übernachtung vor Ort oder späterer Beginn einplanen.`, '§ 5 ArbZG');
  }

  const hotel = issues.some((x) => x.level === 'hotel');
  const errors = issues.some((x) => x.level === 'error');
  const anyRows = out.some((d) => d.rows.length);
  const verdict = !anyRows ? { s: 'warn', title: 'Noch keine Zeiten', text: 'Trage oben die Tätigkeiten ein.' }
    : hotel ? { s: 'bad', title: 'Hotel nötig', text: 'Die Planung überschreitet die gesetzlichen Grenzen ohne Übernachtung.' }
    : errors ? { s: 'warn', title: 'Kein Hotel nötig – Planung anpassen', text: 'Es gibt Verstöße, die ein Hotel nicht löst (z. B. Pausen).' }
    : hasOvernight ? { s: 'ok', title: 'Zulässig mit Übernachtung', text: 'Alle Grenzen werden mit der geplanten Übernachtung eingehalten.' }
    : { s: 'ok', title: 'Kein Hotel nötig', text: 'Alle geprüften Grenzen werden eingehalten.' };
  const order = { hotel: 0, error: 1, warn: 2, info: 3 };
  issues.sort((a, b) => order[a.level] - order[b.level]);
  return { days: out, issues, verdict, hotel };
}

// ---------- Symbole (schlichte Linien-SVGs) ----------
const icon = (path) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const ICONS = {
  clock: icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  gear: icon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  info: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>'),
};

// ---------- Planungs-Ansicht ----------
const actOptions = (R, sel) => `<option value="">Tätigkeit wählen</option>` +
  Object.entries(CLASSES).map(([c, label]) => {
    const acts = R.activities.filter((a) => a.cls === c);
    return acts.length ? `<optgroup label="${label}">${acts.map((a) =>
      `<option value="${esc(a.id)}"${a.id === sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
const clsTag = (R, actId) => {
  const c = R.activities.find((a) => a.id === actId)?.cls;
  return c ? `<span class="tag c-${c}">${CLASSES[c]}</span>` : `<span class="tag c-none">offen</span>`;
};

function lineHtml(R, d, r, i) {
  const f = (k, cls, ph, type = 'text') =>
    `<input class="field ${cls}" type="${type}" data-d="${d}" data-r="${i}" data-f="${k}" value="${esc(r[k])}" placeholder="${ph}" aria-label="${ph}">`;
  return `<div class="line">
    <span class="n">${i + 1}</span>
    ${f('start', 'start', 'Beginn', 'time')}${f('end', 'end', 'Ende', 'time')}
    ${f('from', 'from', 'Von')}${f('to', 'to', 'Nach')}${f('desc', 'desc', 'Beschreibung')}
    <select class="field act" data-d="${d}" data-r="${i}" data-f="act" aria-label="Tätigkeit">${actOptions(R, r.act)}</select>
    <span class="cls" id="cls-${d}-${i}">${clsTag(R, r.act)}</span>
    <button class="btn-del del" data-a="delrow" data-d="${d}" data-r="${i}" aria-label="Zeile ${i + 1} löschen">−</button>
    <button class="grip" data-d="${d}" data-r="${i}" aria-label="Zeile ${i + 1} verschieben (ziehen oder Pfeiltasten)">≡</button>
  </div>`;
}

function sumsTable(A) {
  const sums = A.days.map((d) => `<tr><td>${esc(d.label)}</td><td>${dur(d.einsatz)}</td><td>${dur(d.sum.arbeit)}</td><td>${dur(d.sum.reise)}</td><td>${dur(d.sum.pause)}</td></tr>`).join('');
  const tot = (k) => A.days.reduce((t, d) => t + (k === 'einsatz' ? d.einsatz : d.sum[k]), 0);
  return `<table class="sums"><thead><tr><th></th><th>Einsatzdauer</th><th>Arbeitszeit</th><th>Reisezeit</th><th>Ruhepausen</th></tr></thead>
    <tbody>${sums}${A.days.length > 1 ? `<tr class="total"><td>Gesamt</td><td>${dur(tot('einsatz'))}</td><td>${dur(tot('arbeit'))}</td><td>${dur(tot('reise'))}</td><td>${dur(tot('pause'))}</td></tr>` : ''}</tbody></table>`;
}
const sumsHtml = (plan) => `${sumsTable(analyze(plan))}
    <p class="group-note">Einsatzdauer = Arbeitszeit + Reisezeit + Ruhepausen. Reisezeit ist hier passive Reisezeit (keine Arbeitszeit im Sinne des ArbZG), sie kann trotzdem vergütungspflichtig sein.</p>`;

function verdictHtml(plan) {
  const A = analyze(plan), v = A.verdict;
  return `
    <div class="verdict s-${v.s}" role="status"><span class="dot"></span><div><strong>${v.title}</strong><span>${v.text}</span></div></div>
    ${A.issues.length ? `<ul class="issues">${A.issues.map((x) => `<li class="${x.level}"><div>${esc(x.text)} ${x.law ? `<small>${x.law}</small>` : ''}</div></li>`).join('')}</ul>` : ''}
    ${timelineHtml(A)}`;
}

// Zeitleiste 0–24 Uhr pro Tag; Zeilen über Mitternacht erscheinen auch am Folgetag
function timelineHtml(A) {
  if (!A.days.some((d) => d.rows.length)) return '';
  const all = A.days.flatMap((d) => d.rows).filter((r) => r.cls);
  const rows = A.days.map((d) => {
    const base = d.date ? dayNo(d.date) * 1440 : 0;
    const segs = all.filter((r) => r.e > base && r.s < base + 1440)
      .map((r) => ({ ...r, a: Math.max(r.s, base) - base, b: Math.min(r.e, base + 1440) - base }));
    let covered = 0, end = 0; // Vereinigung der Blöcke = erfasste Zeit
    for (const x of [...segs].sort((p, q) => p.a - q.a)) { covered += Math.max(0, x.b - Math.max(x.a, end)); end = Math.max(end, x.b); }
    return `<div class="tl-row"><span class="tl-label">${esc(d.label)}</span>
      <div class="tl-track" role="img" aria-label="${esc(d.label)}: ${segs.map((x) => `${CLASSES[x.cls]} ${hhmm(x.s)} bis ${hhmm(x.e)}`).join(', ')}">
        ${segs.map((x) => `<span class="tl-seg t-${x.cls}" style="left:${x.a / 14.4}%;width:${(x.b - x.a) / 14.4}%" title="${CLASSES[x.cls]} ${hhmm(x.s)}–${hhmm(x.e)}">${x.b - x.a >= 75 ? dur(x.b - x.a).replace(' h', '') : ''}</span>`).join('')}
      </div><span class="tl-free">${dur(1440 - covered)}</span></div>`;
  }).join('');
  const legend = [...Object.entries(CLASSES), ['frei', 'Private Zeit']].map(([c, l]) => `<span><i class="t-${c}"></i>${l}</span>`).join('');
  return `<div class="tl">
    <div class="tl-row tl-axis"><span class="tl-label"></span><div class="tl-ticks">${[0, 6, 12, 18, 24].map((h) => `<span style="left:${h / 0.24}%">${h}</span>`).join('')}</div><span class="tl-free">Privat</span></div>
    ${rows}
    <div class="tl-legend">${legend}</div></div>`;
}

// ---------- Prüfung vor dem PDF: Daten vollständig und logisch? ----------
function validate(plan, R = rules()) {
  const errs = [];
  const add = (text, d, r, f) => errs.push({ text, d, r, f });
  if (!plan.name?.trim()) add('Name des Einsatzes fehlt.', null, null, 'name');
  if (!plan.person?.trim()) add('Mitarbeiter:in fehlt.', null, null, 'person');
  const seen = {}, spans = [];
  plan.days.forEach((d, di) => {
    const T = `Tag ${di + 1}`;
    if (!d.date) add(`${T}: Datum fehlt.`, di, null, 'date');
    else if (seen[d.date]) add(`${T}: gleiches Datum wie Tag ${seen[d.date]}.`, di, null, 'date');
    else seen[d.date] = di + 1;
    if (!d.rows.length) add(`${T}: keine Zeilen eingetragen.`, di, null, 'date');
    d.rows.forEach((r, ri) => {
      const L = `${T}, Zeile ${ri + 1}`, s = toMin(r.start), e = toMin(r.end);
      const a = R.activities.find((x) => x.id === r.act);
      if (s === null) add(`${L}: Beginn fehlt.`, di, ri, 'start');
      if (e === null) add(`${L}: Ende fehlt.`, di, ri, 'end');
      if (!a) add(`${L}: Tätigkeit fehlt.`, di, ri, 'act');
      else if (FIXED.includes(a.id) && !r.desc?.trim()) add(`${L}: Bei „${a.name}“ bitte eine Beschreibung eintragen.`, di, ri, 'desc');
      if (s === null || e === null) return;
      if (s === e) return add(`${L}: Beginn und Ende sind gleich.`, di, ri, 'end');
      const len = e > s ? e - s : e + 1440 - s;
      if (e < s && len > 16 * 60) add(`${L}: Ende liegt vor Beginn, das wären ${dur(len)} über Mitternacht. Bitte prüfen.`, di, ri, 'end');
      if (d.date) { const b = dayNo(d.date) * 1440 + s; spans.push({ s: b, e: b + len, di, ri, L }); }
    });
  });
  // Überschneidungen, auch über Tagesgrenzen (z. B. Übernachtung bis 08:00 und nächster Tag ab 07:00)
  spans.sort((x, y) => x.s - y.s);
  let last = null;
  for (const c of spans) {
    if (last && c.s < last.e) add(`${c.L} überschneidet sich mit ${last.L} (${hhmm(c.s)}–${hhmm(Math.min(c.e, last.e))}).`, c.di, c.ri, 'start');
    if (!last || c.e > last.e) last = c;
  }
  return errs;
}
const fieldOf = (x) => document.querySelector(x.d === null ? `[data-f="${x.f}"]:not([data-d])`
  : x.r === null ? `[data-d="${x.d}"][data-f="${x.f}"]:not([data-r])` : `[data-d="${x.d}"][data-r="${x.r}"][data-f="${x.f}"]`);
// Live: dezente Markierung + kurze Zeile; nach Tippen auf PDF (open) die volle Liste
function showCheck(plan, open) {
  const errs = validate(plan);
  document.querySelectorAll('.invalid').forEach((el) => el.classList.remove('invalid'));
  errs.forEach((x) => fieldOf(x)?.classList.add('invalid'));
  $('view').classList.toggle('check-open', open);
  $('check').innerHTML = errs.length && !open
    ? `<button class="check-sum" data-a="opencheck"><span class="dot"></span>${errs.length === 1 ? '1 Punkt' : `${errs.length} Punkte`} vor dem PDF offen <span class="chevron">Anzeigen ›</span></button>`
    : errs.length ? `<div class="check" role="alert"><strong>PDF noch nicht möglich. Bitte ${errs.length === 1 ? 'diesen Punkt' : `diese ${errs.length} Punkte`} korrigieren:</strong>
      <ul>${errs.map((x, i) => `<li><button class="check-item" data-a="goto" data-i="${i}">${esc(x.text)}</button></li>`).join('')}</ul></div>`
    : open ? `<div class="check ok" role="status"><strong>Alles stimmig.</strong> Das PDF kann erstellt werden.</div>`
    : `<p class="check-sum ok"><span class="dot"></span>Alles stimmig, PDF bereit.</p>`;
  return errs;
}

function planHtml(plan) {
  const R = rules();
  const days = plan.days.map((d, di) => `
    <section class="day">
      <div class="day-head">
        <h3>Tag ${di + 1}</h3>
        <input class="field" type="date" data-d="${di}" data-f="date" value="${esc(d.date)}" aria-label="Datum Tag ${di + 1}">
        <span class="spacer"></span>
        ${plan.days.length > 1 ? `<button class="btn-text" data-a="delday" data-d="${di}" style="color:var(--danger)">Tag löschen</button>` : ''}
      </div>
      <div class="line head"><span>#</span><span>Beginn</span><span>Ende</span><span>Von</span><span>Nach</span><span>Beschreibung</span><span>Tätigkeit</span><span>Einstufung</span><span></span><span></span></div>
      ${d.rows.map((r, i) => lineHtml(R, di, r, i)).join('')}
      <div class="actions"><button class="btn plain" data-a="addrow" data-d="${di}">＋ Zeile</button></div>
    </section>`).join('');
  return `
    <ul class="group">
      <li><label class="row"><span>Einsatz</span><input class="field" data-f="name" value="${esc(plan.name)}" placeholder="z. B. Dreh Palma"></label></li>
      <li><label class="row"><span>Mitarbeiter:in</span><input class="field" data-f="person" value="${esc(plan.person)}" placeholder="Name"></label></li>
    </ul>
    <p class="group-label">Summen</p>
    <div id="sums">${sumsHtml(plan)}</div>
    ${days}
    <div class="actions"><button class="btn plain" data-a="addday">＋ Weiterer Tag</button></div>
    <p class="group-label">Einschätzung</p>
    <div id="verdict">${verdictHtml(plan)}</div>
    <div id="check"></div>
    <div class="actions"><button class="btn" data-a="pdf">PDF erstellen</button></div>
    <p class="group-label">Planung</p>
    <ul class="group"><li><button class="row danger" data-a="delplan">Planung löschen</button></li></ul>`;
}

function mountPlan(id) {
  const all = plans();
  const plan = all.find((p) => p.id === id);
  const save = () => savePlans(all);
  let open = false;
  const check = () => showCheck(plan, open);
  const rerender = () => { save(); $('view').innerHTML = planHtml(plan); check(); };
  check();
  const view = $('view');

  view.oninput = view.onchange = (ev) => {
    const el = ev.target, f = el.dataset.f;
    if (!f) return;
    if (el.dataset.r !== undefined) plan.days[+el.dataset.d].rows[+el.dataset.r][f] = el.value;
    else if (el.dataset.d !== undefined) plan.days[+el.dataset.d][f] = el.value;
    else plan[f] = el.value;
    save();
    if (f === 'act') $(`cls-${el.dataset.d}-${el.dataset.r}`).innerHTML = clsTag(rules(), el.value);
    if (f === 'name') { $('largeTitle').textContent = el.value || 'Neue Planung'; $('barTitle').textContent = el.value; }
    $('sums').innerHTML = sumsHtml(plan);
    $('verdict').innerHTML = verdictHtml(plan);
    check();
  };
  // Zeile verschieben: Eingeschobene Zeile übernimmt als Beginn das Ende der Zeile davor, Ende bleibt.
  const move = (d, from, to) => {
    const rows = plan.days[d].rows;
    if (to === from || to < 0 || to >= rows.length) return;
    const [r] = rows.splice(from, 1);
    rows.splice(to, 0, r);
    if (to > 0 && rows[to - 1].end) r.start = rows[to - 1].end;
    rerender();
    document.querySelector(`.grip[data-d="${d}"][data-r="${to}"]`)?.focus();
  };
  view.onkeydown = (ev) => {
    const g = ev.target.closest('.grip');
    if (!g || !['ArrowUp', 'ArrowDown'].includes(ev.key)) return;
    ev.preventDefault();
    move(+g.dataset.d, +g.dataset.r, +g.dataset.r + (ev.key === 'ArrowUp' ? -1 : 1));
  };
  // shortcut: kein automatisches Scrollen beim Ziehen an den Bildschirmrand; nachrüsten, falls Tage sehr lang werden.
  view.onpointerdown = (ev) => {
    const g = ev.target.closest('.grip');
    if (!g) return;
    ev.preventDefault();
    const line = g.closest('.line'), from = +g.dataset.r;
    let startY = ev.clientY;
    line.classList.add('dragging');
    g.setPointerCapture(ev.pointerId);
    const sib = (dir) => { let n = line[dir]; while (n && !n.matches('.line:not(.head)')) n = n[dir]; return n; };
    g.onpointermove = (e) => {
      const y = e.clientY, prev = sib('previousElementSibling'), next = sib('nextElementSibling');
      if (prev) { const r = prev.getBoundingClientRect(); if (y < r.top + r.height / 2) { prev.before(line); startY -= r.height; } }
      if (next) { const r = next.getBoundingClientRect(); if (y > r.top + r.height / 2) { next.after(line); startY += r.height; } }
      line.style.transform = `translateY(${y - startY}px)`;
    };
    g.onpointerup = g.onpointercancel = () => {
      g.onpointermove = g.onpointerup = g.onpointercancel = null;
      const to = [...line.parentElement.querySelectorAll('.line:not(.head)')].indexOf(line);
      line.classList.remove('dragging'); line.style.transform = '';
      if (to !== from) move(+g.dataset.d, from, to);
    };
  };
  view.onclick = (ev) => {
    const b = ev.target.closest('[data-a]');
    if (!b) return;
    const d = +b.dataset.d;
    switch (b.dataset.a) {
      case 'addrow': {
        const rows = plan.days[d].rows, last = rows[rows.length - 1];
        const start = last?.end || '08:00';
        rows.push({ start, end: hhmm(toMin(start) + 60), from: last?.to || '', to: '', desc: '', act: '' });
        return rerender();
      }
      case 'delrow': plan.days[d].rows.splice(+b.dataset.r, 1); return rerender();
      case 'addday': {
        const last = plan.days[plan.days.length - 1];
        plan.days.push({ date: last?.date ? isoOf(dayNo(last.date) + 1) : today(), rows: [] });
        return rerender();
      }
      case 'delday': ask(`Tag ${d + 1} mit allen Zeilen löschen?`).then((y) => { if (y) { plan.days.splice(d, 1); rerender(); } }); return;
      case 'delplan':
        ask('Diese Planung wirklich löschen?').then((y) => { if (y) { savePlans(all.filter((p) => p !== plan)); location.hash = '#planungen'; } });
        return;
      case 'opencheck': open = true; check(); return;
      case 'goto': {
        const el = fieldOf(validate(plan)[+b.dataset.i] || {});
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus({ preventScroll: true });
        return;
      }
      case 'pdf':
        open = true;
        if (check().length) return $('check').scrollIntoView({ block: 'center', behavior: 'smooth' });
        $('print').innerHTML = printHtml(plan);
        if (inFrame) ask('In dieser Vorschau ist Drucken gesperrt. Öffne die App direkt in Safari, dann „Als PDF sichern“.', 'OK');
        else window.print();
        return;
    }
  };
}

// ---------- PDF (über Drucken → "Als PDF sichern") ----------
function printHtml(plan) {
  const R = rules(), A = analyze(plan, R);
  const actName = (id) => R.activities.find((a) => a.id === id);
  const days = A.days.map((d) => `
    <h2>${esc(d.label.replace(/\(.*\)/, ''))}· ${deDate(d.date)}</h2>
    <table><thead><tr><th>#</th><th>Beginn</th><th>Ende</th><th>Von</th><th>Nach</th><th>Beschreibung</th><th>Tätigkeit</th><th>Einstufung</th><th>Dauer</th></tr></thead><tbody>
    ${plan.days[d.idx].rows.map((r, i) => {
      const a = actName(r.act), s = toMin(r.start), e = toMin(r.end);
      const len = s === null || e === null ? '' : dur(e - s + (e <= s ? 1440 : 0));
      return `<tr><td>${i + 1}</td><td>${esc(r.start)}</td><td>${esc(r.end)}${e !== null && e <= s ? ' (+1)' : ''}</td><td>${esc(r.from)}</td><td>${esc(r.to)}</td><td>${esc(r.desc)}</td><td>${esc(a?.name || '–')}</td><td>${a ? CLASSES[a.cls] : '–'}</td><td>${len}</td></tr>`;
    }).join('')}</tbody></table>
    <p>Einsatzdauer ${dur(d.einsatz)} · Arbeitszeit ${dur(d.sum.arbeit)} · Reisezeit ${dur(d.sum.reise)} · Ruhepausen ${dur(d.sum.pause)}</p>`).join('');
  return `
    <h1>Production Hours · Einsatzplanung</h1>
    <table class="meta"><tr><td>Einsatz:</td><td><b>${esc(plan.name || '–')}</b></td><td>Mitarbeiter:in:</td><td><b>${esc(plan.person || '–')}</b></td></tr>
    <tr><td>Zeitraum:</td><td>${A.days.length ? `${deDate(A.days[0].date)} – ${deDate(A.days[A.days.length - 1].date)}` : '–'}</td><td>Erstellt:</td><td>${new Date().toLocaleString('de-DE')}</td></tr></table>
    <h2>Summen</h2>${sumsTable(A)}
    ${days}
    <h2>Einschätzung</h2>
    <div class="verdict-p">Ergebnis: ${A.verdict.title}</div>
    ${A.issues.length ? `<p>Begründung:</p><ul>${A.issues.map((x) => `<li>${esc(x.text)} ${x.law}</li>`).join('')}</ul>` : '<p>Keine Auffälligkeiten.</p>'}
    ${timelineHtml(A)}
    <p class="note">Geprüft nach Arbeitszeitgesetz (ArbZG) mit folgenden Regeln: Arbeitszeit regulär ${R.normalH} h, höchstens ${R.maxH} h pro Tag (§ 3); Ruhepause ${R.pause6} min ab 6 h, ${R.pause9} min ab 9 h, Abschnitte ab ${R.pauseBlock} min (§ 4); Ruhezeit mindestens ${R.restH} h (§ 5); passive Reisezeit ${R.travelBreaksRest ? 'unterbricht' : 'unterbricht nicht'} die Ruhezeit.
    Einstufung der Tätigkeiten: ${R.activities.map((a) => `${esc(a.name)} = ${CLASSES[a.cls]}`).join('; ')}.
    Planungshilfe ohne Rechtsberatung. Tarifverträge und Betriebsvereinbarungen können abweichen; die Regeln sind vom Arbeitgeber freizugeben. Der Ausgleich auf durchschnittlich ${R.normalH} h (§ 3) und Feiertage einzelner Bundesländer werden nicht geprüft.</p>
    <div class="sign"><div>Datum, Unterschrift Projektleitung</div><div>Datum, Unterschrift Mitarbeiter:in</div></div>`;
}

// ---------- Bereiche = Menüpunkte ----------
const SECTIONS = [
  {
    id: 'planungen', title: 'Planungen', icon: ICONS.clock,
    actions: () => `<button class="btn-text icon" id="add" aria-label="Neue Planung">＋</button>`,
    render: () => {
      const all = plans();
      if (!all.length) return `<p class="group-note" style="font-size:16px">Noch keine Planungen. Tippe oben rechts auf ＋, um einen Einsatz anzulegen.</p>`;
      return `<ul class="group">${all.map((p) => {
        const A = analyze(p), dates = A.days.map((d) => d.date).filter(Boolean);
        const range = dates.length ? deDate(dates[0]) + (dates.length > 1 ? ` – ${deDate(dates[dates.length - 1])}` : '') : '';
        return `<li><a class="row plan-row" href="#planungen/${p.id}"><span class="verdict s-${A.verdict.s}" style="padding:0;margin:0;background:none"><span class="dot"></span></span>
          <span class="grow">${esc(p.name || 'Ohne Namen')}<span class="sub">${esc(p.person || '')}${p.person && range ? ' · ' : ''}${range} · ${A.verdict.title}</span></span><span class="chevron">›</span></a></li>`;
      }).join('')}</ul>`;
    },
    mount: () => $('add').addEventListener('click', () => {
      const all = plans(), id = Date.now().toString(36);
      all.unshift({ id, name: '', person: '', days: [{ date: today(), rows: [] }] });
      savePlans(all);
      location.hash = '#planungen/' + id;
    }),
    detail: (id) => {
      const plan = plans().find((p) => p.id === id);
      if (!plan) return { title: 'Nicht gefunden', html: '' };
      return { title: plan.name || 'Neue Planung', html: planHtml(plan), mount: () => mountPlan(id), wide: true };
    },
  },
  {
    id: 'einstellungen', title: 'Einstellungen', icon: ICONS.gear,
    render: () => {
      const R = rules();
      const num = (k, label, unit) =>
        `<li><label class="row"><span>${label}</span><span><input class="field" type="number" min="0" step="any" inputmode="decimal" data-k="${k}" value="${R[k]}"> ${unit}</span></label></li>`;
      return `
        <p class="group-label">Grenzwerte</p>
        <ul class="group">
          ${num('normalH', 'Regelarbeitszeit pro Tag (§ 3)', 'h')}
          ${num('maxH', 'Höchstarbeitszeit pro Tag (§ 3)', 'h')}
          ${num('restH', 'Mindest-Ruhezeit (§ 5)', 'h')}
          ${num('pause6', 'Ruhepause ab 6 h Arbeit (§ 4)', 'min')}
          ${num('pause9', 'Ruhepause ab 9 h Arbeit (§ 4)', 'min')}
          ${num('pauseBlock', 'Kürzester zählender Pausenabschnitt', 'min')}
          <li><label class="row"><span>Reisezeit unterbricht Ruhezeit</span><input type="checkbox" data-k="travelBreaksRest" ${R.travelBreaksRest ? 'checked' : ''} style="width:24px;height:24px;accent-color:var(--accent)"></label></li>
        </ul>
        <p class="group-note">Gesetzliche Werte sind voreingestellt. Ändere sie nur, wenn ein Tarifvertrag oder eine Betriebsvereinbarung das erlaubt.</p>
        <p class="group-label">Tätigkeiten und Einstufung</p>
        <ul class="group">${R.activities.map((a, i) => FIXED.includes(a.id) ? `
          <li><div class="row"><span style="padding-left:10px">${esc(a.name)}</span><span class="detail" style="margin-right:54px">${CLASSES[a.cls]}</span></div></li>` : `
          <li><div class="row">
            <input class="field left" data-i="${i}" data-k="name" value="${esc(a.name)}" aria-label="Name der Tätigkeit">
            <select class="field" data-i="${i}" data-k="cls" style="max-width:170px" aria-label="Einstufung">${Object.entries(CLASSES).map(([c, l]) => `<option value="${c}"${c === a.cls ? ' selected' : ''}>${l}</option>`).join('')}</select>
            <button class="btn-del" data-a="delact" data-i="${i}" aria-label="${esc(a.name)} entfernen">−</button>
          </div></li>`).join('')}
          <li><button class="row" data-a="addact" style="color:var(--accent-text)">＋ Tätigkeit hinzufügen</button></li>
        </ul>
        <p class="group-note">Arbeitszeit zählt für die Höchstgrenze. Reisezeit ist passive Reisezeit (z. B. als Passagier ohne Arbeitsauftrag) und keine Arbeitszeit im Sinne des ArbZG.</p>
        <p class="group-label">Zurücksetzen</p>
        <ul class="group">
          <li><button class="row" data-a="resetrules" style="color:var(--accent-text);justify-content:center">Regeln auf gesetzliche Standardwerte</button></li>
          <li><button class="row danger" data-a="wipe">Alle Planungen löschen</button></li>
        </ul>
        <p class="group-note">Alle Daten werden nur auf diesem Gerät gespeichert.</p>`;
    },
    mount: () => {
      const view = $('view');
      const saveR = (fn) => { const R = rules(); fn(R); store.set('rules', R); };
      view.onchange = (ev) => {
        const el = ev.target, k = el.dataset.k;
        if (!k) return;
        saveR((R) => {
          if (el.dataset.i !== undefined) R.activities[+el.dataset.i][k] = el.value;
          else if (el.type === 'checkbox') R[k] = el.checked;
          else if (el.value !== '' && +el.value >= 0) R[k] = +el.value;
        });
      };
      view.onclick = async (ev) => {
        const b = ev.target.closest('[data-a]');
        if (!b) return;
        if (b.dataset.a === 'addact') saveR((R) => R.activities.push({ id: 'a' + Date.now().toString(36), name: 'Neue Tätigkeit', cls: 'arbeit' }));
        if (b.dataset.a === 'delact') {
          const R = rules(), a = R.activities[+b.dataset.i];
          if (!(await ask(`„${a.name}“ entfernen? Zeilen mit dieser Tätigkeit werden als „offen“ markiert.`, 'Entfernen'))) return;
          saveR((R) => R.activities.splice(+b.dataset.i, 1));
        }
        if (b.dataset.a === 'resetrules' && await ask('Alle Regeln und Tätigkeiten auf die Standardwerte zurücksetzen?', 'Zurücksetzen')) store.set('rules', {});
        if (b.dataset.a === 'wipe' && await ask('Alle Planungen löschen? Das lässt sich nicht rückgängig machen.')) savePlans([]);
        route();
      };
    },
  },
  {
    id: 'info', title: 'Info', icon: ICONS.info,
    render: () => `
      <div class="prose">
        <h3>So funktioniert es</h3>
        <p>Lege unter „Planungen“ einen Einsatz an, trage pro Tag die Tätigkeiten mit Beginn und Ende ein. Die App ordnet jede Tätigkeit automatisch ein und zeigt oben, ob ein Hotel nötig ist und warum.</p>
        <h3>Begriffe nach Arbeitszeitgesetz</h3>
        <ul>
          <li><b>Arbeitszeit</b> (§ 2): Zeit vom Beginn bis Ende der Arbeit ohne Ruhepausen. Höchstens 8 h, bis 10 h wenn im Durchschnitt von 6 Monaten 8 h nicht überschritten werden (§ 3).</li>
          <li><b>Ruhepause</b> (§ 4): Unterbrechung während des Arbeitstags. Mindestens 30 min bei mehr als 6 h, 45 min bei mehr als 9 h, in Abschnitten von mindestens 15 min. Nicht länger als 6 h am Stück ohne Pause arbeiten.</li>
          <li><b>Ruhezeit</b> (§ 5): Mindestens 11 h ununterbrochen zwischen Arbeitsende und nächstem Arbeitsbeginn.</li>
          <li><b>Reisezeit</b>: Selbst fahren oder reisen mit Arbeitsauftrag ist Arbeitszeit. Reisen als Passagier ohne Arbeitsauftrag ist nach der Rechtsprechung des Bundesarbeitsgerichts in der Regel keine Arbeitszeit im Sinne des ArbZG, kann aber vergütungspflichtig sein.</li>
          <li><b>Nachtzeit</b> (§ 2): 23 bis 6 Uhr. <b>Sonn- und Feiertage</b> (§§ 9–11): Beschäftigung nur mit Ausnahme, Ersatzruhetag.</li>
        </ul>
        <h3>Bei Reisen ins Ausland</h3>
        <p>Für Einsätze in EU/EWR-Ländern und der Schweiz eine A1-Bescheinigung beantragen.</p>
        <h3>Wichtiger Hinweis</h3>
        <p class="muted">Production Hours ist eine Planungshilfe und keine Rechtsberatung. Die Regeln unter „Einstellungen“ sollten einmal von der Personalabteilung oder einer Fachanwältin bzw. einem Fachanwalt für Arbeitsrecht freigegeben werden. Tarifverträge und Betriebsvereinbarungen können abweichen. Nicht geprüft werden: der Ausgleich auf 8 h im 6-Monats-Durchschnitt, Feiertage einzelner Bundesländer, Zeitumstellung.</p>
      </div>`,
  },
];

// ---------- Navigation ----------
$('nav').innerHTML = SECTIONS.map((s) =>
  `<li><a href="#${s.id}" data-id="${s.id}">${s.icon}<span>${s.title}</span></a></li>`).join('');

function route() {
  const [id, sub] = location.hash.slice(1).split('/');
  const section = SECTIONS.find((s) => s.id === id) || SECTIONS[0];
  document.querySelectorAll('#nav a').forEach((a) => {
    if (a.dataset.id === section.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  let title = section.title, html, mount = section.mount, actions = section.actions?.() || '', wide = false;
  if (sub !== undefined && section.detail) {
    const d = section.detail(decodeURIComponent(sub));
    title = d.title; html = d.html; mount = d.mount; actions = ''; wide = d.wide;
    $('back').hidden = false;
    $('back').onclick = () => { location.hash = '#' + section.id; };
  } else {
    html = section.render();
    $('back').hidden = true;
  }
  $('largeTitle').textContent = title;
  $('barTitle').textContent = title;
  $('barActions').innerHTML = actions;
  $('view').className = wide ? 'wide' : '';
  $('view').oninput = $('view').onchange = $('view').onclick = $('view').onkeydown = $('view').onpointerdown = null;
  $('view').innerHTML = html;
  $('scroll').scrollTop = 0;
  document.title = title;
  mount?.();
}

// Großer Titel wird beim Scrollen zum kleinen Titel in der Leiste
$('scroll').addEventListener('scroll', () => {
  document.querySelector('.bar').classList.toggle('scrolled', $('scroll').scrollTop > 40);
}, { passive: true });

addEventListener('hashchange', route);
route();

// ---------- Offline-Fähigkeit ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
