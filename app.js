/* Kochbuch – PWA (Supabase + GitHub Pages), Teil von TeoNet */
'use strict';

// Versionsnummer 0.X.Y – neue Funktion: X + 1 (Y auf 0); Fehlerkorrektur oder Anpassung: Y + 1
const VERSION = '0.2.2';

const CFG = window.KOCHBUCH_CONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
  db: { schema: 'kochbuch' },
});

// ------------------------------------------------------------------ Zustand
const S = {
  me: null,             // eigenes Profil { id, name, rollen }
  kategorien: [],       // alle Kategorien und Subkategorien
  rezepte: [],          // alle Rezepte
  listen: [],           // eigene Listen mit listen_rezepte
  einst: { titel: 'Teos Kochbuch' },
  suche: '', tags: new Set(), // Suche
};
const ROLLEN = [['leser', 'Leser:in'], ['redakteur', 'Redakteur:in'], ['admin', 'Admin']];
const ROLLENNAME = Object.fromEntries(ROLLEN);

// ------------------------------------------------------------------ Hilfen
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Strich-Symbole (lucide, 24er-Raster) statt Emojis, wie in der Karate-App; .ico in styles.css verfeinert Größe und Farbe
const ICONS = {
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  uhr: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  besteck: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  datei: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  stift: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
  muell: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  liste: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  ordner: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};
const ico = (n) => `<svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-.2em" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const main = () => $('#main');
function toast(text, ms = 2800) {
  const t = $('#toast'); t.textContent = text; t.classList.add('zeigen');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('zeigen'), ms);
}
function fehler(e) { console.error(e); toast('Fehler: ' + (e?.message || e), 5000); }
async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}
function zeigeModal(titel, inhalt, binden) {
  return new Promise((fertig) => {
    const hg = document.createElement('div');
    hg.className = 'modal-hg';
    hg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(titel)}">
      <div class="modal-kopf"><h2>${esc(titel)}</h2><button class="icon-btn" data-zu aria-label="Schließen">${ico('x')}</button></div>
      <div class="modal-inhalt">${inhalt}</div></div>`;
    document.body.appendChild(hg);
    const zu = (wert) => { hg.remove(); fertig(wert); };
    $('[data-zu]', hg).onclick = () => zu();
    hg.addEventListener('click', (e) => { if (e.target === hg) zu(); });
    if (binden) binden($('.modal-inhalt', hg), zu);
  });
}
const hinweisModal = (titel, inhalt) => zeigeModal(titel, inhalt + '<p><button data-ok>OK</button></p>',
  (el, zu) => { $('[data-ok]', el).onclick = () => zu(); });
const frage = (titel, text, ja = 'Ja', nein = 'Abbrechen') => zeigeModal(titel, `<p>${text}</p>
  <div class="zeile" style="margin-top:1rem"><button data-ja>${esc(ja)}</button><button class="zweit" data-nein>${esc(nein)}</button></div>`,
(el, zu) => { $('[data-ja]', el).onclick = () => zu(true); $('[data-nein]', el).onclick = () => zu(false); });
const datumZeit = (ts) => new Date(ts).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' });
const normal = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const dateiname = (t) => String(t).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Rezept';

// Rollen
const hat = (r) => !!S.me && (S.me.rollen.includes(r) || S.me.rollen.includes('admin'));
const darfLesen = () => !!S.me && S.me.rollen.length > 0;
const darfSchreiben = () => hat('redakteur');
const istAdmin = () => hat('admin');

// Kategorien
const kat = (id) => S.kategorien.find((k) => k.id === id);
const hauptKats = () => S.kategorien.filter((k) => !k.eltern_id).sort((a, b) => a.sortierung - b.sortierung || a.name.localeCompare(b.name, 'de'));
const subKats = (id) => S.kategorien.filter((k) => k.eltern_id === id).sort((a, b) => a.sortierung - b.sortierung || a.name.localeCompare(b.name, 'de'));
const katPfad = (id) => { const k = kat(id); if (!k) return ''; const e = k.eltern_id ? kat(k.eltern_id) : null; return e ? `${e.name} › ${k.name}` : k.name; };
const katOptionen = (gew) => `<option value="">– ohne Kategorie –</option>` + hauptKats().map((h) => `<optgroup label="${esc(h.name)}">
  <option value="${h.id}" ${gew === h.id ? 'selected' : ''}>${esc(h.name)} (ohne Subkategorie)</option>
  ${subKats(h.id).map((s) => `<option value="${s.id}" ${gew === s.id ? 'selected' : ''}>${esc(h.name)} › ${esc(s.name)}</option>`).join('')}</optgroup>`).join('');
const alleTags = () => [...new Set(S.rezepte.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b, 'de'));
const nachTitel = (a, b) => a.titel.localeCompare(b.titel, 'de');

const ladeListen = () => q(sb.from('listen').select('*, listen_rezepte(rezept_id, position)').eq('besitzer', S.me.id).order('erstellt'));
async function ladeDaten() {
  const [k, r, l, e, n] = await Promise.all([
    q(sb.from('kategorien').select('*').order('sortierung')),
    q(sb.from('rezepte').select('*')),
    ladeListen(),
    q(sb.from('einstellungen').select('*').eq('id', 1).maybeSingle()),
    sb.from('profile').select('id, name'),   // Namen für „Hinzugefügt von“ (Fehler egal)
  ]);
  S.kategorien = k; S.rezepte = r.sort(nachTitel); S.listen = l; if (e) S.einst = e;
  S.namen = Object.fromEntries((n.data || []).map((x) => [x.id, x.name]));
}
// Name einer Person im Kochbuch (Profilname)
const personName = (id) => (id && S.namen?.[id]) || '';
const datumKurz = (ts) => (ts ? new Date(ts).toLocaleDateString('de-AT') : '');

// Download nur einmal anbieten (die Datei wird nirgends gespeichert)
let dlLink = null;
function dlEntfernen() {
  if (!dlLink) return;
  URL.revokeObjectURL(dlLink.href); dlLink.remove(); dlLink = null;
  document.removeEventListener('click', dlKlickAnderswo, true);
}
function dlKlickAnderswo(e) { if (dlLink && !dlLink.contains(e.target)) dlEntfernen(); }
window.addEventListener('hashchange', dlEntfernen);
function downloadAnbieten(ziel, bytes, name, typ = 'application/pdf') {
  dlEntfernen();
  const a = document.createElement('a');
  a.className = 'btn download'; a.innerHTML = ico('download') + ' ' + esc(name) + ' herunterladen';
  a.href = URL.createObjectURL(new Blob([bytes], { type: typ }));
  a.download = name;
  a.onclick = () => setTimeout(dlEntfernen, 500);
  ziel.appendChild(a); dlLink = a;
  setTimeout(() => document.addEventListener('click', dlKlickAnderswo, true), 0);
}

// ------------------------------------------------------------------ Navigation
function seiten() {
  const l = [];
  l.push({ id: 'suche', titel: 'Alle Rezepte & Suche', gruppe: 'Rezepte' });
  l.push({ id: 'listen', titel: 'Meine Listen', gruppe: 'Rezepte' });
  if (darfSchreiben()) l.push({ id: 'neu', titel: '+ Neues Rezept', gruppe: 'Rezepte' });
  for (const h of hauptKats()) {
    const g = h.name;
    l.push({ id: 'k/' + h.id, titel: subKats(h.id).length ? 'Alle' : 'Alle Rezepte', gruppe: g, kat: true });
    for (const s of subKats(h.id)) l.push({ id: 'k/' + s.id, titel: s.name, gruppe: g, kat: true });
  }
  if (S.rezepte.some((r) => !kat(r.kategorie_id))) l.push({ id: 'k/ohne', titel: 'Ohne Kategorie', gruppe: 'Weitere', kat: true });
  if (darfSchreiben()) l.push({ id: 'import', titel: 'Import & Export', gruppe: 'Verwaltung' });
  if (istAdmin()) {
    l.push({ id: 'kategorien', titel: 'Kategorien', gruppe: 'Verwaltung' });
    l.push({ id: 'benutzer', titel: 'Benutzer:innen & Rollen', gruppe: 'Verwaltung' });
  }
  l.push({ id: 'konto', titel: 'TeoNet-Konto', gruppe: 'Konto' });
  l.push({ id: 'profil', titel: 'Profil', gruppe: 'Konto' });
  return l;
}

// eingeklappte Menügruppen (im Browser gemerkt)
function navZu() { try { return JSON.parse(localStorage.getItem('kbNavZu') || '[]'); } catch { return []; } }
function zeichneNav(aktiv) {
  const nav = $('#nav');
  const zu = navZu();
  let html = '', gruppe = '';
  for (const s of (darfLesen() ? seiten() : seiten().filter((x) => ['konto', 'profil'].includes(x.id)))) {
    if (s.gruppe !== gruppe) {
      if (gruppe) html += '</div>';
      gruppe = s.gruppe;
      const offen = !zu.includes(gruppe);
      html += `<button type="button" class="gruppe${s.kat ? ' kat' : ''}" data-gruppe="${esc(gruppe)}" aria-expanded="${offen}">
        <span>${esc(gruppe)}</span><span class="pfeil" aria-hidden="true">▾</span></button>
        <div class="gruppe-inhalt" ${offen ? '' : 'hidden'}>`;
    }
    html += `<a href="#${s.id}" class="${s.id === aktiv ? 'aktiv' : ''}">${esc(s.titel)}</a>`;
  }
  if (gruppe) html += '</div>';
  html += `<a href="anleitung.html" target="_blank" rel="noopener" class="nav-hell">Anleitung</a>`;
  html += `<button id="abmelden" class="nav-hell">Abmelden</button>`;
  html += `<div class="version">Version ${VERSION} · <a href="changelog.html" target="_blank" rel="noopener">Änderungen</a></div>`;
  nav.innerHTML = html;
  $('#abmelden').onclick = async () => { await sb.auth.signOut(); location.hash = ''; start(); };
  $$('button.gruppe', nav).forEach((b) => b.onclick = () => {
    const offen = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(offen));
    b.nextElementSibling.hidden = !offen;
    const liste = navZu().filter((x) => x !== b.dataset.gruppe);
    if (!offen) liste.push(b.dataset.gruppe);
    try { localStorage.setItem('kbNavZu', JSON.stringify(liste)); } catch (e) { /* egal */ }
  });
  $$('a', nav).forEach((a) => a.addEventListener('click', () => nav.classList.remove('offen')));
}

async function route() {
  if (!S.me) return;
  const [teil, id, zusatz] = location.hash.slice(1).split('/');
  let aktiv = teil;
  const seite = {
    suche: () => seiteSuche(), listen: () => (id ? seiteListe(id) : seiteListen()), neu: () => seiteBearbeiten(null),
    k: () => seiteKategorie(id), r: () => (zusatz === 'bearbeiten' ? seiteBearbeiten(id) : seiteRezept(id)),
    import: () => seiteImport(), kategorien: () => seiteKategorien(), benutzer: () => seiteBenutzer(),
    konto: () => TeoNet.kontoSeite(), profil: () => seiteProfil(),
  };
  if (!darfLesen() && !['konto', 'profil'].includes(teil)) { location.hash = '#profil'; return; }
  if (!seite[teil]) { location.hash = '#suche'; return; }
  if (teil === 'k') aktiv = 'k/' + id;
  if (teil === 'listen' && id) aktiv = 'listen';
  if (teil === 'r') { const r = S.rezepte.find((x) => x.id === id); aktiv = r && kat(r.kategorie_id) ? 'k/' + r.kategorie_id : 'suche'; }
  zeichneNav(aktiv);
  $('#wer').textContent = S.me.name + (S.me.rollen.length ? ' · ' + S.me.rollen.map((r) => ROLLENNAME[r] || r).join(', ') : '');
  window.scrollTo(0, 0);
  try { await seite[teil](); } catch (e) { main().innerHTML = `<p class="fehler">${esc(e.message || e)}</p>`; console.error(e); }
}

// ------------------------------------------------------------------ Rezeptlisten (Suche, Kategorie)
function treffer(r, suche, tags) {
  if (tags.size && ![...tags].every((t) => r.tags.some((x) => x.toLowerCase() === t.toLowerCase()))) return false;
  if (!suche) return true;
  const heu = normal([r.titel, r.tags.join(' '), r.zutaten.map((z) => `${z.menge || ''} ${z.zutat || ''} ${z.abschnitt || ''}`).join(' '),
    r.zubereitung.join(' '), r.notizen || '', r.quelle || '', katPfad(r.kategorie_id)].join(' '));
  return normal(suche).split(/\s+/).filter(Boolean).every((w) => heu.includes(w));
}

function rezeptKarten(liste) {
  if (!liste.length) return '<p class="leer">Keine Rezepte gefunden.</p>';
  return `<div class="rezept-liste">${liste.map((r) => `<a class="karte rezept-karte" href="#r/${r.id}">
    <div class="rk-titel">${esc(r.titel)}</div>
    <div class="klein">${esc(katPfad(r.kategorie_id) || 'ohne Kategorie')}${r.portionen ? ' · ' + esc(r.portionen) : ''}${r.zeit ? ' · ' + ico('uhr') + ' ' + esc(r.zeit) : ''}</div>
    ${r.tags.length ? `<div>${r.tags.map((t) => `<span class="chip">#${esc(t)}</span>`).join('')}</div>` : ''}</a>`).join('')}</div>`;
}

function suchListe(titel, basis, hinweis = '') {
  const tags = [...new Set(basis.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b, 'de'));
  for (const t of [...S.tags]) if (!tags.includes(t)) S.tags.delete(t);
  main().innerHTML = `<h1>${esc(titel)}</h1>${hinweis}
    <div class="suchfeld"><input id="such" type="search" placeholder="Suchen: Titel, Zutat, Zubereitung, Tag …" value="${esc(S.suche)}" aria-label="Suchen" autocomplete="off"></div>
    ${tags.length ? `<div class="tag-filter" aria-label="Nach Tags filtern">${tags.map((t) => `<button type="button" class="chip tag${S.tags.has(t) ? ' an' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}
      ${S.tags.size ? `<button type="button" class="chip" id="tagsWeg">${ico('x')} Filter löschen</button>` : ''}</div>` : ''}
    <p class="klein" id="anzahl"></p><div id="ergebnis"></div>`;
  const zeigen = () => {
    const l = basis.filter((r) => treffer(r, S.suche, S.tags));
    $('#anzahl').textContent = `${l.length} von ${basis.length} Rezept${basis.length === 1 ? '' : 'en'}`;
    $('#ergebnis').innerHTML = rezeptKarten(l);
  };
  zeigen();
  $('#such').oninput = (e) => { S.suche = e.target.value; zeigen(); };
  $$('[data-tag]').forEach((b) => b.onclick = () => {
    const t = b.dataset.tag;
    if (S.tags.has(t)) S.tags.delete(t); else S.tags.add(t);
    suchListe(titel, basis, hinweis); $('#such').focus();
  });
  const weg = $('#tagsWeg'); if (weg) weg.onclick = () => { S.tags.clear(); suchListe(titel, basis, hinweis); };
}

async function seiteSuche() { suchListe('Alle Rezepte', S.rezepte); }

async function seiteKategorie(id) {
  if (id === 'ohne') return suchListe('Ohne Kategorie', S.rezepte.filter((r) => !kat(r.kategorie_id)));
  const k = kat(id);
  if (!k) { location.hash = '#suche'; return; }
  const subs = subKats(k.id);
  const ids = [k.id, ...subs.map((s) => s.id)];
  const hinweis = !k.eltern_id && subs.length ? `<div class="sub-reiter">${subs.map((s) => `<a class="chip" href="#k/${s.id}">${esc(s.name)} (${S.rezepte.filter((r) => r.kategorie_id === s.id).length})</a>`).join('')}</div>` : '';
  suchListe(katPfad(k.id), S.rezepte.filter((r) => ids.includes(r.kategorie_id)), hinweis);
}

// ------------------------------------------------------------------ Rezept ansehen
const FELDNAME = { titel: 'Titel', kategorie: 'Kategorie', portionen: 'Portionen', zeit: 'Zeit', zutaten: 'Zutaten', zubereitung: 'Zubereitung', notizen: 'Notizen', quelle: 'Quelle', tags: 'Tags' };
const AKTION = { erstellt: 'erstellt', geaendert: 'geändert', geloescht: 'gelöscht', importiert: 'importiert' };
function wertText(feld, w) {
  if (w === null || w === undefined || w === '') return '–';
  if (feld === 'zutaten') return w.map((z) => (z.abschnitt ? `[${z.abschnitt}]` : `${z.menge || ''} ${z.zutat || ''}`.trim() || '(Leerzeile)')).join(' · ');
  if (feld === 'zubereitung') return w.map((s, i) => `${i + 1}. ${s}`).join(' ');
  if (Array.isArray(w)) return w.join(', ');
  return String(w);
}
// Bei Listen nur zeigen, was dazukam bzw. wegfiel
function listenDiff(feld, alt, neu) {
  const t = (x) => wertText(feld, [x]).replace(/^1\. /, '');
  const a = (alt || []).map(t), n = (neu || []).map(t);
  const weg = a.filter((x) => !n.includes(x)), dazu = n.filter((x) => !a.includes(x));
  if (!weg.length && !dazu.length) return '<span class="klein">Reihenfolge geändert</span>';
  return (dazu.length ? `<div class="neu-text">+ ${dazu.map(esc).join('<br>+ ')}</div>` : '') + (weg.length ? `<div class="alt-text">− ${weg.map(esc).join('<br>− ')}</div>` : '');
}

async function seiteRezept(id) {
  dlEntfernen();
  let r = S.rezepte.find((x) => x.id === id);
  if (!r) { r = await q(sb.from('rezepte').select('*').eq('id', id).maybeSingle()); if (!r) { main().innerHTML = '<p class="leer">Dieses Rezept gibt es nicht (mehr).</p>'; return; } }
  const zutaten = r.zutaten || [];
  main().innerHTML = `<div class="rezept">
    <p class="klein"><a href="${kat(r.kategorie_id) ? '#k/' + r.kategorie_id : '#suche'}">← ${esc(katPfad(r.kategorie_id) || 'Alle Rezepte')}</a></p>
    <h1>${esc(r.titel)}</h1>
    ${r.tags.length ? `<p>${r.tags.map((t) => `<a class="chip" href="#suche" data-tag="${esc(t)}">#${esc(t)}</a>`).join('')}</p>` : ''}
    ${r.portionen || r.zeit ? `<p class="klein">${r.portionen ? ico('besteck') + ' ' + esc(r.portionen) : ''}${r.portionen && r.zeit ? ' · ' : ''}${r.zeit ? ico('uhr') + ' ' + esc(r.zeit) : ''}</p>` : ''}
    <div class="zeile knopfleiste">
      <button id="pdf">${ico('datei')} PDF</button><button class="zweit" id="zurListe">${ico('plus')} Zu Liste</button>
      ${darfSchreiben() ? `<a class="btn zweit" href="#r/${r.id}/bearbeiten">${ico('stift')} Bearbeiten</a><button class="zweit" id="loe">${ico('muell')} Löschen</button>` : ''}
    </div><div id="dlZiel"></div>
    <h2>Zutaten</h2>
    ${zutaten.length ? `<div class="tabelle-scroll"><table class="zutaten"><thead><tr><th>Menge</th><th>Zutat</th></tr></thead><tbody>
      ${zutaten.map((z) => (z.abschnitt ? `<tr class="abschnitt"><td colspan="2">${esc(z.abschnitt)}</td></tr>`
        : `<tr><td class="menge">${esc(z.menge || '')}</td><td>${esc(z.zutat || '')}</td></tr>`)).join('')}</tbody></table></div>` : '<p class="leer">Keine Zutaten eingetragen.</p>'}
    <h2>Zubereitung</h2>
    ${r.zubereitung.length ? `<ol class="schritte">${r.zubereitung.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : '<p class="leer">Keine Schritte eingetragen.</p>'}
    ${r.notizen ? `<h2>Notizen</h2><p style="white-space:pre-wrap">${esc(r.notizen)}</p>` : ''}
    ${r.quelle ? `<p class="klein">Quelle: ${/^https?:\/\//.test(r.quelle) ? `<a href="${esc(r.quelle)}" target="_blank" rel="noopener">${esc(r.quelle)}</a>` : esc(r.quelle)}</p>` : ''}
    <p class="klein">Hinzugefügt${personName(r.erstellt_von) ? ` von <b>${esc(personName(r.erstellt_von))}</b>` : ''} am ${esc(datumKurz(r.erstellt))}${r.geaendert_von && (r.geaendert_von !== r.erstellt_von || datumKurz(r.geaendert) !== datumKurz(r.erstellt))
      ? ` · zuletzt geändert${personName(r.geaendert_von) ? ` von <b>${esc(personName(r.geaendert_von))}</b>` : ''} am ${esc(datumKurz(r.geaendert))}` : ''}</p>
    <details class="karte verlauf" id="verlauf"><summary><b>Änderungsverlauf</b></summary><p class="laden">Lädt …</p></details></div>`;
  $$('[data-tag]').forEach((a) => a.onclick = () => { S.tags = new Set([a.dataset.tag]); S.suche = ''; });
  $('#pdf').onclick = async () => {
    try {
      const bytes = await RezeptPdf.rezeptPdf(PDFLib, r, S.einst.titel);
      downloadAnbieten($('#dlZiel'), bytes, dateiname(r.titel) + '.pdf');
    } catch (e) { fehler(e); }
  };
  $('#zurListe').onclick = () => zuListeDialog([r.id]);
  const loe = $('#loe');
  if (loe) loe.onclick = async () => {
    const ok = await frage('Rezept löschen?', `Bist du sicher, dass du <b>„${esc(r.titel)}“</b> löschen möchtest? Das Rezept verschwindet auch aus allen Listen. Der Änderungsverlauf bleibt erhalten.`, 'Ja, löschen');
    if (!ok) return;
    try { await q(sb.from('rezepte').delete().eq('id', r.id)); S.rezepte = S.rezepte.filter((x) => x.id !== r.id); toast('Rezept gelöscht'); location.hash = kat(r.kategorie_id) ? '#k/' + r.kategorie_id : '#suche'; }
    catch (e) { fehler(e); }
  };
  $('#verlauf').addEventListener('toggle', async (e) => {
    if (!e.target.open || e.target.dataset.geladen) return;
    e.target.dataset.geladen = '1';
    try {
      const v = await q(sb.from('verlauf').select('*').eq('rezept_id', r.id).order('zeit', { ascending: false }).limit(200));
      $('#verlauf').innerHTML = '<summary><b>Änderungsverlauf</b></summary>' + (v.length ? `<ul class="verlauf-liste">${v.map((x) => `<li>
        <div><b>${esc(datumZeit(x.zeit))}</b> · ${esc(x.wer_name || 'unbekannt')} hat das Rezept ${AKTION[x.aktion] || esc(x.aktion)}</div>
        ${Object.entries(x.aenderungen || {}).map(([feld, d]) => `<div class="aenderung"><span class="feld">${esc(FELDNAME[feld] || feld)}:</span>
          ${['zutaten', 'zubereitung'].includes(feld) ? listenDiff(feld, d.alt, d.neu)
            : `<span class="alt-text">${esc(wertText(feld, d.alt))}</span> → <span class="neu-text">${esc(wertText(feld, d.neu))}</span>`}</div>`).join('')}</li>`).join('')}</ul>`
        : '<p class="leer">Noch keine Einträge.</p>');
    } catch (err) { fehler(err); }
  });
}

// ------------------------------------------------------------------ Zu Liste hinzufügen
async function zuListeDialog(rezeptIds) {
  await zeigeModal('Zu Liste hinzufügen', `
    ${S.listen.length ? `<p class="klein" style="margin-top:0">Listen anhaken (sie sind privat – nur du siehst sie):</p>
      <div>${S.listen.map((l) => `<label class="check" style="display:flex"><input type="checkbox" data-l="${l.id}" ${rezeptIds.every((id) => l.listen_rezepte.some((x) => x.rezept_id === id)) ? 'checked' : ''}>${esc(l.name)}
        <span class="klein">&nbsp;(${l.listen_rezepte.length})</span></label>`).join('')}</div>` : '<p class="klein" style="margin-top:0">Du hast noch keine Liste.</p>'}
    <label for="neueListe">Neue Liste</label><input id="neueListe" maxlength="80" placeholder="z. B. Weihnachtsessen">
    <p><button data-ok>Speichern</button></p>`, (el, zu) => {
    $('[data-ok]', el).onclick = async () => {
      try {
        const name = $('#neueListe', el).value.trim();
        const ziel = $$('[data-l]', el).filter((c) => c.checked).map((c) => c.dataset.l);
        const nichtMehr = $$('[data-l]', el).filter((c) => !c.checked).map((c) => c.dataset.l);
        if (name) { const l = await q(sb.from('listen').insert({ name }).select('id').single()); ziel.push(l.id); }
        for (const lid of ziel) {
          const l = S.listen.find((x) => x.id === lid);
          let pos = l ? Math.max(0, ...l.listen_rezepte.map((x) => x.position)) : 0;
          const neu = rezeptIds.filter((id) => !l || !l.listen_rezepte.some((x) => x.rezept_id === id)).map((id) => ({ liste_id: lid, rezept_id: id, position: ++pos }));
          if (neu.length) await q(sb.from('listen_rezepte').insert(neu));
        }
        if (rezeptIds.length === 1) {
          for (const lid of nichtMehr) {
            const l = S.listen.find((x) => x.id === lid);
            if (l && l.listen_rezepte.some((x) => x.rezept_id === rezeptIds[0])) await q(sb.from('listen_rezepte').delete().eq('liste_id', lid).eq('rezept_id', rezeptIds[0]));
          }
        }
        S.listen = await ladeListen();
        toast('Listen gespeichert'); zu();
      } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ Meine Listen
async function seiteListen() {
  dlEntfernen();
  main().innerHTML = `<h1>Meine Listen</h1>
    <p class="hinweis">Deine Listen sind privat. Rezepte fügst du beim Rezept mit „Zu Liste“ hinzu. Jede Liste kannst du als gesammeltes PDF herunterladen.</p>
    <div class="karte"><form id="fListe" class="zeile"><input id="lName" maxlength="80" placeholder="Name der neuen Liste" required style="flex:1"><button type="submit">Liste anlegen</button></form></div>
    ${S.listen.length ? S.listen.map((l) => `<a class="karte rezept-karte" href="#listen/${l.id}"><div class="rk-titel">${ico('liste')} ${esc(l.name)}</div>
      <div class="klein">${l.listen_rezepte.length} Rezept${l.listen_rezepte.length === 1 ? '' : 'e'}</div></a>`).join('') : '<p class="leer">Noch keine Listen.</p>'}`;
  $('#fListe').onsubmit = async (e) => {
    e.preventDefault();
    try { const l = await q(sb.from('listen').insert({ name: $('#lName').value.trim() }).select('*, listen_rezepte(rezept_id, position)').single()); S.listen.push(l); location.hash = '#listen/' + l.id; }
    catch (err) { fehler(err); }
  };
}

async function seiteListe(id) {
  dlEntfernen();
  const l = S.listen.find((x) => x.id === id);
  if (!l) { location.hash = '#listen'; return; }
  const eintraege = l.listen_rezepte.slice().sort((a, b) => a.position - b.position).map((x) => S.rezepte.find((r) => r.id === x.rezept_id)).filter(Boolean);
  main().innerHTML = `<p class="klein"><a href="#listen">← Meine Listen</a></p>
    <h1>${esc(l.name)}</h1>
    <div class="zeile knopfleiste"><button id="lPdf" ${eintraege.length ? '' : 'disabled'}>${ico('datei')} Gesammeltes PDF</button>
      <button class="zweit" id="lUm">Umbenennen</button><button class="zweit" id="lLoe">Liste löschen</button></div><div id="dlZiel"></div>
    ${eintraege.length ? `<div class="karte"><ol class="liste-rezepte">${eintraege.map((r, i) => `<li data-r="${r.id}"><a href="#r/${r.id}">${esc(r.titel)}</a>
      <span class="klein">${esc(katPfad(r.kategorie_id))}</span>
      <span class="aktionen"><button class="zweit klein-btn" data-hoch ${i ? '' : 'disabled'} aria-label="nach oben">↑</button><button class="zweit klein-btn" data-runter ${i < eintraege.length - 1 ? '' : 'disabled'} aria-label="nach unten">↓</button>
      <button class="zweit klein-btn" data-weg aria-label="aus der Liste entfernen">${ico('x')}</button></span></li>`).join('')}</ol></div>`
    : '<p class="leer">Die Liste ist leer. Öffne ein Rezept und tippe auf „Zu Liste“.</p>'}`;
  const neuLaden = async () => { S.listen = await ladeListen(); seiteListe(id); };
  const reihenfolge = async (ids) => {
    for (const [i, rid] of ids.entries()) await q(sb.from('listen_rezepte').update({ position: i + 1 }).eq('liste_id', id).eq('rezept_id', rid));
    neuLaden();
  };
  $$('li[data-r]').forEach((li) => {
    const ids = eintraege.map((r) => r.id), i = ids.indexOf(li.dataset.r);
    $('[data-hoch]', li).onclick = () => { [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; reihenfolge(ids).catch(fehler); };
    $('[data-runter]', li).onclick = () => { [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; reihenfolge(ids).catch(fehler); };
    $('[data-weg]', li).onclick = async () => { try { await q(sb.from('listen_rezepte').delete().eq('liste_id', id).eq('rezept_id', li.dataset.r)); neuLaden(); } catch (e) { fehler(e); } };
  });
  $('#lPdf').onclick = async () => {
    try {
      $('#lPdf').disabled = true;
      const bytes = await RezeptPdf.sammelPdf(PDFLib, { titel: l.name, untertitel: `Liste aus ${S.einst.titel}`, buchTitel: S.einst.titel, abschnitte: [{ titel: null, rezepte: eintraege }] });
      downloadAnbieten($('#dlZiel'), bytes, dateiname(l.name) + '.pdf');
    } catch (e) { fehler(e); } finally { $('#lPdf').disabled = false; }
  };
  $('#lUm').onclick = async () => {
    const n = prompt('Neuer Name der Liste:', l.name);
    if (!n || !n.trim()) return;
    try { await q(sb.from('listen').update({ name: n.trim() }).eq('id', id)); neuLaden(); } catch (e) { fehler(e); }
  };
  $('#lLoe').onclick = async () => {
    if (!(await frage('Liste löschen?', `Liste <b>„${esc(l.name)}“</b> löschen? Die Rezepte selbst bleiben erhalten.`, 'Ja, löschen'))) return;
    try { await q(sb.from('listen').delete().eq('id', id)); S.listen = S.listen.filter((x) => x.id !== id); location.hash = '#listen'; } catch (e) { fehler(e); }
  };
}

// ------------------------------------------------------------------ Rezept bearbeiten / neu
const ZUT_KNOEPFE = `<span class="zut-knoepfe"><button type="button" class="zweit klein-btn" data-auf aria-label="nach oben">↑</button><button type="button" class="zweit klein-btn" data-ab aria-label="nach unten">↓</button><button type="button" class="zweit klein-btn" data-x aria-label="entfernen">${ico('x')}</button></span>`;
const zutatZeile = (z = { menge: '', zutat: '' }) => z.abschnitt !== undefined && z.abschnitt !== null
  ? `<div class="zut-zeile abschnitt"><input data-abschnitt value="${esc(z.abschnitt)}" placeholder="Abschnitt, z. B. Füllung" aria-label="Abschnitt">
      ${ZUT_KNOEPFE}</div>`
  : `<div class="zut-zeile"><input data-menge value="${esc(z.menge || '')}" placeholder="Menge" aria-label="Menge"><input data-zutat value="${esc(z.zutat || '')}" placeholder="Zutat" aria-label="Zutat">
      ${ZUT_KNOEPFE}</div>`;

async function seiteBearbeiten(id) {
  if (!darfSchreiben()) { location.hash = id ? '#r/' + id : '#suche'; return; }
  const r = id ? S.rezepte.find((x) => x.id === id) : { titel: '', kategorie_id: null, tags: [], zutaten: [{ menge: '', zutat: '' }], zubereitung: [], portionen: '', zeit: '', notizen: '', quelle: '' };
  if (!r) { location.hash = '#suche'; return; }
  const geaendertVorher = r.geaendert;
  main().innerHTML = `<h1>${id ? 'Rezept bearbeiten' : 'Neues Rezept'}</h1>
    <form id="fRez" class="karte">
      <label for="rTitel" style="margin-top:0">Titel *</label><input id="rTitel" required maxlength="200" value="${esc(r.titel)}">
      <label for="rKat">Kategorie / Subkategorie</label><select id="rKat">${katOptionen(r.kategorie_id)}</select>
      <div class="raster">
        <div><label for="rPort">Portionen</label><input id="rPort" maxlength="80" value="${esc(r.portionen || '')}" placeholder="z. B. Für 12 Portionen"></div>
        <div><label for="rZeit">Zeit</label><input id="rZeit" maxlength="80" value="${esc(r.zeit || '')}" placeholder="z. B. 45 min"></div>
      </div>
      <label for="rTags">Tags</label><input id="rTags" list="tagVorschlag" value="${esc(r.tags.join(', '))}" placeholder="mit Komma trennen, z. B. vegetarisch, schnell">
      <datalist id="tagVorschlag">${alleTags().map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      <div id="tagChips" class="klein"></div>
      <label>Zutaten</label>
      <p class="klein" style="margin-top:0">Eine Zeile pro Zutat. „Abschnitt“ fügt eine Zwischenüberschrift ein (z. B. „Füllung“), eine leere Zeile bleibt als Abstand erhalten.</p>
      <div id="zutaten">${(r.zutaten.length ? r.zutaten : [{ menge: '', zutat: '' }]).map(zutatZeile).join('')}</div>
      <p class="zeile"><button type="button" class="zweit klein-btn" id="zutPlus">+ Zutat</button><button type="button" class="zweit klein-btn" id="absPlus">+ Abschnitt</button></p>
      <label for="rSchritte">Zubereitung</label>
      <p class="klein" style="margin-top:0">Ein Schritt pro Zeile – die Nummern setzt die App selbst.</p>
      <textarea id="rSchritte" rows="10">${esc(r.zubereitung.join('\n'))}</textarea>
      <label for="rNotiz">Notizen</label><textarea id="rNotiz" rows="3">${esc(r.notizen || '')}</textarea>
      <label for="rQuelle">Quelle</label><input id="rQuelle" maxlength="300" value="${esc(r.quelle || '')}" placeholder="z. B. Oma Scholz oder https://…">
      <p class="zeile" style="margin-top:1rem"><button type="submit">Speichern</button><a class="btn zweit" href="${id ? '#r/' + id : '#suche'}">Abbrechen</a></p>
    </form>`;
  const tagsLesen = () => $('#rTags').value.split(/[,;]/).map((t) => t.trim().replace(/^#/, '')).filter(Boolean);
  const tagsZeigen = () => { $('#tagChips').innerHTML = tagsLesen().map((t) => `<span class="chip">#${esc(t)}</span>`).join(''); };
  $('#rTags').oninput = tagsZeigen; tagsZeigen();
  const verdrahten = () => $$('.zut-zeile').forEach((z) => {
    $('[data-x]', z).onclick = () => { z.remove(); };
    $('[data-auf]', z).onclick = () => { if (z.previousElementSibling) z.parentNode.insertBefore(z, z.previousElementSibling); };
    $('[data-ab]', z).onclick = () => { if (z.nextElementSibling) z.parentNode.insertBefore(z.nextElementSibling, z); };
    $$('input', z).forEach((i) => i.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); z.insertAdjacentHTML('afterend', zutatZeile()); verdrahten(); $('input', z.nextElementSibling).focus(); }
    });
  });
  verdrahten();
  $('#zutPlus').onclick = () => { $('#zutaten').insertAdjacentHTML('beforeend', zutatZeile()); verdrahten(); $$('#zutaten [data-menge]').at(-1).focus(); };
  $('#absPlus').onclick = () => { $('#zutaten').insertAdjacentHTML('beforeend', zutatZeile({ abschnitt: '' })); verdrahten(); $$('#zutaten [data-abschnitt]').at(-1).focus(); };
  $('#fRez').onsubmit = async (e) => {
    e.preventDefault();
    const zutaten = $$('.zut-zeile').map((z) => ($('[data-abschnitt]', z) ? { abschnitt: $('[data-abschnitt]', z).value.trim() }
      : { menge: $('[data-menge]', z).value.trim(), zutat: $('[data-zutat]', z).value.trim() })).filter((z) => z.abschnitt !== '');
    while (zutaten.length && !zutaten.at(-1).abschnitt && !zutaten.at(-1).menge && !zutaten.at(-1).zutat) zutaten.pop();
    const daten = {
      titel: $('#rTitel').value.trim(), kategorie_id: $('#rKat').value || null,
      portionen: $('#rPort').value.trim() || null, zeit: $('#rZeit').value.trim() || null, tags: tagsLesen(), zutaten,
      zubereitung: $('#rSchritte').value.split('\n').map((s) => s.trim().replace(/^\d+[.)]\s+/, '')).filter(Boolean),
      notizen: $('#rNotiz').value.trim() || null, quelle: $('#rQuelle').value.trim() || null,
    };
    try {
      let neu;
      if (id) {
        // Hat inzwischen jemand anderer gespeichert?
        const akt = await q(sb.from('rezepte').select('geaendert').eq('id', id).maybeSingle());
        if (!akt) return toast('Das Rezept wurde inzwischen gelöscht.', 5000);
        if (akt.geaendert !== geaendertVorher && !(await frage('Inzwischen geändert', 'Jemand anderer hat dieses Rezept geändert, während du es bearbeitet hast. Trotzdem deine Fassung speichern? (Die andere Änderung steht im Änderungsverlauf.)', 'Ja, speichern'))) return;
        neu = await q(sb.from('rezepte').update(daten).eq('id', id).select('*').single());
        S.rezepte = S.rezepte.map((x) => (x.id === id ? neu : x));
      } else {
        neu = await q(sb.from('rezepte').insert(daten).select('*').single());
        S.rezepte.push(neu); S.rezepte.sort(nachTitel);
      }
      toast('Gespeichert'); location.hash = '#r/' + neu.id;
    } catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Import & Export
const BEISPIEL = [{
  titel: 'Kaiserschmarrn', kategorie: 'Nachspeisen', subkategorie: '', portionen: 'Für 4 Portionen', zeit: '30 min', tags: ['süß', 'österreichisch'],
  zutaten: [{ menge: '4', zutat: 'Eier' }, { menge: '200g', zutat: 'Mehl' }, { abschnitt: 'Zum Servieren' }, { menge: '2 EL', zutat: 'Staubzucker' }],
  zubereitung: ['Eier trennen.', 'Teig rühren und in der Pfanne backen.', 'Zerreißen und mit Staubzucker bestreuen.'], notizen: '', quelle: '',
}];

function normalisieren(liste) {
  if (!Array.isArray(liste)) liste = liste && Array.isArray(liste.rezepte) ? liste.rezepte : null;
  if (!liste) throw new Error('Die Datei enthält keine Liste von Rezepten.');
  return liste.map((r, i) => {
    if (!r || typeof r !== 'object') throw new Error(`Eintrag ${i + 1} ist kein Rezept.`);
    const titel = String(r.titel || r.title || '').trim();
    if (!titel) throw new Error(`Rezept Nr. ${i + 1} hat keinen Titel.`);
    let zut = r.zutaten || [];
    if (typeof zut === 'string') zut = zut.split('\n');
    zut = zut.map((z) => {
      if (typeof z === 'string') {
        const t = z.trim();
        if (/^##\s*/.test(t)) return { abschnitt: t.replace(/^##\s*/, '') };
        const [m, ...rest] = t.split('|');
        return rest.length ? { menge: m.trim(), zutat: rest.join('|').trim() } : { menge: '', zutat: t };
      }
      if (z && z.abschnitt) return { abschnitt: String(z.abschnitt) };
      return { menge: String(z?.menge ?? ''), zutat: String(z?.zutat ?? '') };
    });
    let schritte = r.zubereitung || [];
    if (typeof schritte === 'string') schritte = schritte.split('\n');
    schritte = schritte.map((s) => String(s).trim().replace(/^\d+[.)]\s+/, '')).filter(Boolean);
    let tags = r.tags || [];
    if (typeof tags === 'string') tags = tags.split(/[,;]/);
    return { titel, kategorie: String(r.kategorie || '').trim(), subkategorie: String(r.subkategorie || '').trim(), portionen: String(r.portionen || '').trim(),
      zeit: String(r.zeit || '').trim(), zutaten: zut, zubereitung: schritte, notizen: String(r.notizen || '').trim(), quelle: String(r.quelle || '').trim(),
      tags: tags.map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean) };
  });
}

async function seiteImport() {
  dlEntfernen();
  main().innerHTML = `<h1>Import &amp; Export</h1>
    <h2>Rezepte importieren</h2>
    <div class="karte">
      <p style="margin-top:0">Zwei Formate werden unterstützt:</p>
      <ul class="liste">
        <li><b>Word (.docx)</b> im Aufbau von „Teos Kochbuch“: <i>Überschrift 1</i> = Kategorie, <i>Überschrift 2</i> = Rezept
          (gibt es darunter <i>Überschrift 3</i>, ist Überschrift 2 eine Subkategorie), Absatz „Zutaten“ mit Tabelle <i>Menge | Zutat</i>,
          Absatz „Zubereitung“ mit den Schritten. Optional ein Absatz „Tags: süß, schnell“.</li>
        <li><b>JSON</b> – das Format des Exports unten. Gut zum Sichern und zum Übertragen zwischen Kochbüchern.
          <a href="#" id="beispiel">Beispiel herunterladen</a></li>
      </ul>
      <label for="datei">Datei auswählen</label><input type="file" id="datei" accept=".docx,.json,application/json,application/vnd.openxmlformats-officedocument.wordprocessingml.document">
      <div id="vorschau"></div>
    </div>
    <h2>Exportieren</h2>
    <div class="karte">
      <p style="margin-top:0">Alle ${S.rezepte.length} Rezepte mit Kategorien und Tags.</p>
      <div class="zeile"><button id="expJson" class="zweit">Als JSON (Sicherung)</button><button id="expPdf">${ico('datei')} Ganzes Kochbuch als PDF</button></div>
      <div id="dlZiel"></div></div>`;
  $('#beispiel').onclick = (e) => { e.preventDefault(); downloadAnbieten($('#vorschau'), JSON.stringify(BEISPIEL, null, 2), 'kochbuch-beispiel.json', 'application/json'); };
  $('#datei').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const v = $('#vorschau');
    v.innerHTML = '<p class="laden">Datei wird gelesen …</p>';
    try {
      let rezepte, warnungen = [];
      if (/\.docx$/i.test(f.name)) ({ rezepte, warnungen } = await DocxImport.lesenDocx(f));
      else rezepte = JSON.parse(await f.text());
      rezepte = normalisieren(rezepte);
      if (!rezepte.length) { v.innerHTML = '<p class="fehler">In der Datei wurden keine Rezepte gefunden.</p>'; return; }
      const vorhanden = new Set(S.rezepte.map((r) => r.titel.toLowerCase()));
      const doppelt = rezepte.filter((r) => vorhanden.has(r.titel.toLowerCase()));
      const fehlend = [...new Set(rezepte.flatMap((r) => {
        if (!r.kategorie) return [];
        const h = hauptKats().find((k) => k.name.toLowerCase() === r.kategorie.toLowerCase());
        if (!h) return [r.kategorie + (r.subkategorie ? ' › ' + r.subkategorie : '')];
        if (r.subkategorie && !subKats(h.id).some((s) => s.name.toLowerCase() === r.subkategorie.toLowerCase())) return [r.kategorie + ' › ' + r.subkategorie];
        return [];
      }))];
      v.innerHTML = `<h3>Vorschau: ${rezepte.length} Rezept${rezepte.length === 1 ? '' : 'e'}</h3>
        ${warnungen.length ? `<div class="warnung">${warnungen.map(esc).join('<br>')}</div>` : ''}
        <div class="tabelle-scroll"><table><thead><tr><th>Rezept</th><th>Kategorie</th><th>Zutaten</th><th>Schritte</th></tr></thead><tbody>
        ${rezepte.map((r, i) => `<tr><td><label class="check" style="margin:0"><input type="checkbox" data-i="${i}" ${vorhanden.has(r.titel.toLowerCase()) ? '' : 'checked'}>${esc(r.titel)}</label>
          ${vorhanden.has(r.titel.toLowerCase()) ? ' <span class="chip vielleicht">gibt es schon</span>' : ''}</td>
          <td class="klein">${esc(r.kategorie + (r.subkategorie ? ' › ' + r.subkategorie : '')) || '–'}</td><td>${r.zutaten.filter((z) => z.zutat || z.menge).length}</td><td>${r.zubereitung.length}</td></tr>`).join('')}
        </tbody></table></div>
        ${doppelt.length ? `<p class="klein">${doppelt.length} Rezept(e) mit gleichem Titel gibt es schon – sie sind abgewählt. Anhaken, um sie trotzdem (als zusätzliches Rezept) zu importieren.</p>` : ''}
        ${fehlend.length ? (istAdmin() ? `<label class="check"><input type="checkbox" id="katAnlegen" checked>Fehlende Kategorien anlegen: ${fehlend.map(esc).join(', ')}</label>`
          : `<p class="warnung">Diese Kategorien gibt es noch nicht: ${fehlend.map(esc).join(', ')}. Nur Admins können sie anlegen – die Rezepte landen sonst unter „Ohne Kategorie“.</p>`) : ''}
        <p><button id="impLos">Ausgewählte importieren</button></p>`;
      $('#impLos').onclick = async () => {
        const auswahl = $$('[data-i]', v).filter((c) => c.checked).map((c) => rezepte[Number(c.dataset.i)]);
        if (!auswahl.length) return toast('Bitte mindestens ein Rezept auswählen.');
        $('#impLos').disabled = true;
        try {
          const summe = { rezepte: 0, neue_kategorien: 0, ohne_kategorie: 0 };
          for (let i = 0; i < auswahl.length; i += 40) {
            const e2 = await q(sb.rpc('importieren', { p_rezepte: auswahl.slice(i, i + 40), p_kategorien_anlegen: !!$('#katAnlegen')?.checked }));
            Object.keys(summe).forEach((k) => { summe[k] += e2[k] || 0; });
          }
          await ladeDaten();
          v.innerHTML = `<p class="ok">${ico('check')} ${summe.rezepte} Rezept(e) importiert${summe.neue_kategorien ? `, ${summe.neue_kategorien} Kategorie(n) angelegt` : ''}${summe.ohne_kategorie ? `, ${summe.ohne_kategorie} ohne Kategorie` : ''}.</p>`;
          zeichneNav('import'); $('#datei').value = '';
        } catch (err) { fehler(err); $('#impLos').disabled = false; }
      };
    } catch (err) { v.innerHTML = `<p class="fehler">${esc(err.message || err)}</p>`; }
  };
  $('#expJson').onclick = () => {
    const daten = S.rezepte.map((r) => {
      const k = kat(r.kategorie_id), e = k && k.eltern_id ? kat(k.eltern_id) : null;
      return { titel: r.titel, kategorie: e ? e.name : (k ? k.name : ''), subkategorie: e ? k.name : '', portionen: r.portionen || '', zeit: r.zeit || '',
        tags: r.tags, zutaten: r.zutaten, zubereitung: r.zubereitung, notizen: r.notizen || '', quelle: r.quelle || '' };
    });
    downloadAnbieten($('#dlZiel'), JSON.stringify(daten, null, 2), `kochbuch-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  };
  $('#expPdf').onclick = async () => {
    try {
      $('#expPdf').disabled = true;
      const abschnitte = [];
      for (const h of hauptKats()) {
        const ids = [h.id, ...subKats(h.id).map((s) => s.id)];
        // Reihenfolge: zuerst direkt in der Kategorie, dann je Subkategorie
        const rez = ids.flatMap((id) => S.rezepte.filter((r) => r.kategorie_id === id));
        if (rez.length) abschnitte.push({ titel: h.name, rezepte: rez });
      }
      const ohne = S.rezepte.filter((r) => !kat(r.kategorie_id));
      if (ohne.length) abschnitte.push({ titel: 'Weitere Rezepte', rezepte: ohne });
      const bytes = await RezeptPdf.sammelPdf(PDFLib, { titel: S.einst.titel, buchTitel: S.einst.titel, abschnitte });
      downloadAnbieten($('#dlZiel'), bytes, dateiname(S.einst.titel) + '.pdf');
    } catch (e) { fehler(e); } finally { $('#expPdf').disabled = false; }
  };
}

// ------------------------------------------------------------------ Kategorien (Admin)
async function seiteKategorien() {
  if (!istAdmin()) { location.hash = '#suche'; return; }
  const anzahl = (id) => S.rezepte.filter((r) => r.kategorie_id === id).length;
  main().innerHTML = `<h1>Kategorien</h1>
    <p class="hinweis">Kategorien erscheinen links als Reiter, die Subkategorien darunter. Mit ↑ ↓ legst du die Reihenfolge fest.
      Löschen geht nur, wenn eine Kategorie leer ist (keine Rezepte und keine Subkategorien).</p>
    <div class="karte"><form id="fKat" class="raster">
      <div><label for="kName" style="margin-top:0">Name *</label><input id="kName" required maxlength="60"></div>
      <div><label for="kEltern" style="margin-top:0">Ebene</label><select id="kEltern"><option value="">Neue Kategorie</option>
        ${hauptKats().map((h) => `<option value="${h.id}">Subkategorie von „${esc(h.name)}“</option>`).join('')}</select></div>
      <div style="align-self:end"><button type="submit">Anlegen</button></div></form></div>
    ${hauptKats().map((h, i, alle) => `<div class="karte kat-karte" data-k="${h.id}">
      <div class="zeile"><b class="wachsen">${ico('ordner')} ${esc(h.name)} <span class="klein">(${anzahl(h.id)} direkt)</span></b>
        <button class="zweit klein-btn" data-auf ${i ? '' : 'disabled'}>↑</button><button class="zweit klein-btn" data-ab ${i < alle.length - 1 ? '' : 'disabled'}>↓</button>
        <button class="zweit klein-btn" data-um>Umbenennen</button><button class="zweit klein-btn" data-loe>Löschen</button></div>
      ${subKats(h.id).map((s, j, subs) => `<div class="zeile sub" data-k="${s.id}"><span class="wachsen">└ ${esc(s.name)} <span class="klein">(${anzahl(s.id)})</span></span>
        <button class="zweit klein-btn" data-auf ${j ? '' : 'disabled'}>↑</button><button class="zweit klein-btn" data-ab ${j < subs.length - 1 ? '' : 'disabled'}>↓</button>
        <button class="zweit klein-btn" data-um>Umbenennen</button><button class="zweit klein-btn" data-verschieben>Verschieben</button><button class="zweit klein-btn" data-loe>Löschen</button></div>`).join('')}
    </div>`).join('') || '<p class="leer">Noch keine Kategorien.</p>'}
    <h2>Titel des Kochbuchs</h2>
    <div class="karte"><form id="fTitel" class="zeile"><input id="bTitel" maxlength="60" value="${esc(S.einst.titel)}" required style="flex:1"><button type="submit">Speichern</button></form>
      <p class="klein">Steht auf der Titelseite und in der Fußzeile der PDFs.</p></div>`;
  const neu = async () => { await ladeDaten(); zeichneNav('kategorien'); seiteKategorien(); };
  $('#fKat').onsubmit = async (e) => {
    e.preventDefault();
    const eltern = $('#kEltern').value || null;
    const geschw = eltern ? subKats(eltern) : hauptKats();
    try { await q(sb.from('kategorien').insert({ name: $('#kName').value.trim(), eltern_id: eltern, sortierung: (Math.max(0, ...geschw.map((k) => k.sortierung)) + 10) })); toast('Angelegt'); neu(); }
    catch (err) { fehler(/kategorien_name_uq|duplicate/.test(err.message) ? new Error('Diesen Namen gibt es auf dieser Ebene schon.') : err); }
  };
  $$('[data-k]').forEach((el) => {
    const id = el.dataset.k, k = kat(id);
    const knopf = (n) => $(`:scope > ${el.classList.contains('kat-karte') ? '.zeile > ' : ''}[data-${n}]`, el);
    const geschw = () => (k.eltern_id ? subKats(k.eltern_id) : hauptKats()).map((x) => x.id);
    const schieben = async (d) => {
      const ids = geschw(), i = ids.indexOf(id);
      [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
      try { await q(sb.rpc('kategorien_sortieren', { p_ids: ids })); neu(); } catch (err) { fehler(err); }
    };
    knopf('auf').onclick = () => schieben(-1);
    knopf('ab').onclick = () => schieben(1);
    knopf('um').onclick = async () => {
      const n = prompt('Neuer Name:', k.name);
      if (!n || !n.trim() || n.trim() === k.name) return;
      try { await q(sb.from('kategorien').update({ name: n.trim() }).eq('id', id)); neu(); } catch (err) { fehler(err); }
    };
    knopf('loe').onclick = async () => {
      if (anzahl(id) || subKats(id).length) return hinweisModal('Löschen nicht möglich', `<p>„${esc(k.name)}“ ist nicht leer. Verschiebe zuerst die Rezepte${subKats(id).length ? ' und Subkategorien' : ''} oder lösche sie.</p>`);
      if (!(await frage('Kategorie löschen?', `„${esc(k.name)}“ wirklich löschen?`, 'Ja, löschen'))) return;
      try { await q(sb.from('kategorien').delete().eq('id', id)); toast('Gelöscht'); neu(); } catch (err) { fehler(err); }
    };
    const ver = knopf('verschieben');
    if (ver) ver.onclick = () => zeigeModal('Subkategorie verschieben', `<label for="vZiel" style="margin-top:0">„${esc(k.name)}“ verschieben nach</label>
      <select id="vZiel">${hauptKats().map((h) => `<option value="${h.id}" ${h.id === k.eltern_id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}<option value="">– eigene Kategorie (keine Subkategorie mehr) –</option></select>
      <p><button data-ok>Verschieben</button></p>`, (m, zu) => {
      $('[data-ok]', m).onclick = async () => {
        try { await q(sb.from('kategorien').update({ eltern_id: $('#vZiel', m).value || null }).eq('id', id)); zu(); neu(); } catch (err) { fehler(err); }
      };
    });
  });
  $('#fTitel').onsubmit = async (e) => {
    e.preventDefault();
    try { await q(sb.from('einstellungen').update({ titel: $('#bTitel').value.trim() }).eq('id', 1)); S.einst.titel = $('#bTitel').value.trim(); toast('Gespeichert'); } catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Benutzer:innen & Rollen (Admin)
async function seiteBenutzer() {
  if (!istAdmin()) { location.hash = '#suche'; return; }
  const m = await q(sb.rpc('mitglieder'));
  main().innerHTML = `<h1>Benutzer:innen &amp; Rollen</h1>
    <p class="hinweis"><b>Leser:in</b> sieht alle Rezepte, sucht, legt Listen an und lädt PDFs herunter (Standardrolle).
      <b>Redakteur:in</b> erstellt, bearbeitet und löscht Rezepte. <b>Admin</b> verwaltet Kategorien und Rollen und darf alles.
      Häkchen speichert sofort. Wer freigeschaltet werden muss (Einstellung unten), erscheint als <span class="chip vielleicht">Anfrage</span>.</p>
    <div id="regEinst"></div>
    <div class="tabelle-scroll"><table><thead><tr><th>Name</th>${ROLLEN.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr></thead><tbody>
      ${m.map((p) => `<tr data-id="${p.id}"><td>${esc(p.name)}${p.status === 'beantragt' ? ' <span class="chip vielleicht">Anfrage</span>' : ''}${p.aktiv === false ? ' <span class="chip">inaktiv</span>' : ''}
        <div class="klein">TeoNet: ${esc(p.konto || '')}</div></td>
        ${ROLLEN.map(([r]) => `<td><input type="checkbox" data-r="${r}" ${p.rollen.includes(r) ? 'checked' : ''} aria-label="${ROLLENNAME[r]}"></td>`).join('')}
        <td>${p.status === 'beantragt' ? '<button class="zweit klein-btn" data-ab>Ablehnen</button>' : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  // Einstellung „Registrierungen genehmigen“ aus teonet.js (kommt mit dem gemeinsamen Code)
  if (TeoNet.registrierungKarte) TeoNet.registrierungKarte($('#regEinst')).catch(console.error);
  $$('tr[data-id]').forEach((tr) => {
    const id = tr.dataset.id;
    $$('[data-r]', tr).forEach((cb) => cb.onchange = async () => {
      const rollen = $$('[data-r]', tr).filter((x) => x.checked).map((x) => x.dataset.r);
      try { await q(sb.rpc('setze_rollen', { p_user: id, p_rollen: rollen })); toast('Rollen gespeichert'); if (id === S.me.id) { await ladeMich(); route(); } }
      catch (e) { cb.checked = !cb.checked; fehler(e); }
    });
    const ab = $('[data-ab]', tr);
    if (ab) ab.onclick = async () => {
      if (!(await frage('Anfrage ablehnen?', 'Die Person bekommt keinen Zugang zum Kochbuch.', 'Ablehnen'))) return;
      try { await q(sb.rpc('zugang_ablehnen', { p_user: id })); seiteBenutzer(); } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ Profil
async function seiteProfil() {
  main().innerHTML = `<h1>Profil</h1>
    <div class="karte"><form id="fName">
      <label for="pName" style="margin-top:0">Name im Kochbuch</label>
      <div class="zeile"><input id="pName" maxlength="40" value="${esc(S.me.name)}" style="flex:1"><button type="submit">Speichern</button></div>
      <p class="klein">So erscheinst du im Änderungsverlauf der Rezepte. Anmeldename, E-Mail und Passwort änderst du unter <a href="#konto">TeoNet-Konto</a>.</p>
      <div class="klein">Rollen: ${S.me.rollen.length ? S.me.rollen.map((r) => ROLLENNAME[r] || r).join(', ') : 'noch keine – ein:e Admin muss dich freischalten.'}</div>
    </form></div>`;
  $('#fName').onsubmit = async (e) => {
    e.preventDefault();
    try { await q(sb.rpc('setze_name', { p_name: $('#pName').value })); await ladeMich(); toast('Gespeichert'); route(); } catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Anmeldung (TeoNet)
TeoNet.init({
  sb, gruppe: 'kochbuch', appName: CFG.APP_NAME || 'Kochbuch', logo: '🍳', logoBild: 'icons/icon-192.png', main,
  pflichtHtml: async (vorschlag) => `<label for="pfName">Name im Kochbuch</label>
    <input id="pfName" maxlength="40" value="${esc(vorschlag || '')}" required placeholder="erscheint im Änderungsverlauf">`,
  pflichtLesen: () => {
    const anzeigename = $('#pfName').value.trim();
    if (anzeigename.length < 2) throw new Error('Bitte einen Namen angeben (mindestens 2 Zeichen).');
    return { anzeigename };
  },
  nachAnmeldung: () => start(),
});

async function ladeMich() {
  const p = await q(sb.from('profile').select('*').eq('id', S.me.id).maybeSingle());
  if (p) Object.assign(S.me, { name: p.name, rollen: p.rollen, aktiv: p.aktiv });
  return p;
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { S.me = null; return TeoNet.anmeldeSeite(); }
  let st;
  try { st = await TeoNet.status(); }
  catch (e) { main().innerHTML = `<p class="fehler">${esc(e.message || e)}</p>`; return; }
  if (!st.konto) { main().innerHTML = '<p class="fehler">Zu deinem Login gibt es kein TeoNet-Konto. Bitte wende dich an eine:n Superadmin.</p>'; return; }
  if (!st.konto.aktiv) { await sb.auth.signOut(); S.me = null; return TeoNet.anmeldeSeite('login', 'Dein TeoNet-Konto ist gesperrt. Bitte wende dich an eine:n Superadmin.'); }
  if (st.konto.passwort_aendern) { S.me = null; return TeoNet.passwortSeite(st.konto); }
  if (!st.mitglied) { S.me = null; return TeoNet.zugangSeite(st.konto); }
  if (st.mitglied.status === 'beantragt') { S.me = null; return TeoNet.warteSeite(st.konto); }
  S.me = { id: session.user.id, name: '', rollen: [] };
  let p;
  try { p = await ladeMich(); } catch (e) { fehler(e); }
  if (!p) { main().innerHTML = '<p class="fehler">Dein Kochbuch-Profil wurde nicht gefunden. Ist die Datenbank eingerichtet und das Schema „kochbuch“ freigegeben?</p>'; return; }
  if (p.aktiv === false) { await sb.auth.signOut(); S.me = null; return TeoNet.anmeldeSeite('login', 'Du bist im Kochbuch inaktiv geschaltet. Bitte wende dich an eine:n Admin.'); }
  if (darfLesen()) { try { await ladeDaten(); } catch (e) { fehler(e); } }
  $('#kopf').hidden = false; $('#nav').hidden = false;
  if (!location.hash) location.hash = darfLesen() ? '#suche' : '#profil';
  await route();
  try { await TeoNet.nachrichten(zeigeModal); } catch (e) { console.error(e); }
}

$('#menuBtn').onclick = () => $('#nav').classList.toggle('offen');
window.addEventListener('hashchange', route);
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.me) { S.me = null; TeoNet.anmeldeSeite(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
