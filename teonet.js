/* TeoNet – gemeinsame Anmeldung, Registrierung und Konto-Seite für alle TeoNet-Apps.
 * Wird in jeder App gleich eingebunden. Die App gibt beim Start an, wer sie ist und welche
 * Pflichtdaten sie bei der Registrierung braucht:
 *
 *   TeoNet.init({
 *     sb,                         // Supabase-Client
 *     gruppe: 'karate',           // ID der App in der Tabelle „gruppen“
 *     appName: 'Karate Einteilung', logo: '🥋',
 *     logoBild: 'icons/icon-192.png',          // optional: App-Icon statt Emoji auf den Anmeldeseiten
 *     main: () => element,        // Bereich für die Seiten
 *     pflichtHtml: async (vorschlag) => '…',   // Formularfelder der Pflichtdaten (oder '')
 *     pflichtLesen: () => ({ … }),             // Pflichtdaten auslesen; wirft Error mit Hinweis
 *     nachAnmeldung: async () => {},           // App neu starten
 *     registrierung: true,                     // false = nur Anmelden (z. B. Superadmin-App)
 *   });
 */
'use strict';

window.TeoNet = (() => {
  let C = null;
  // TeoNet-Tabellen liegen immer im Schema „public“ (die App selbst kann ein eigenes Schema haben)
  const tn = () => (C.sb.schema ? C.sb.schema('public') : C.sb);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const zeigeToast = (t, ms = 2800) => { const el = $('#toast'); if (!el) return alert(t); el.textContent = t; el.classList.add('zeigen'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('zeigen'), ms); };

  function init(opts) { C = opts; marke(); }

  // Logo der App für Überschriften: App-Icon (logoBild), sonst Emoji (logo)
  const logoHtml = () => C.logoBild
    ? `<img src="${esc(C.logoBild)}" alt="" class="tn-applogo" style="width:1.6em;height:1.6em;vertical-align:-.45em;margin-right:.35em;border-radius:.3em">`
    : esc(C.logo || '');

  // ---------------------------------------------------------------- TeoNet-Marke rechts unten (in jeder App)
  const TN_ZEICHEN = '<svg viewBox="0 0 120 120" width="22" height="22" aria-hidden="true"><rect width="120" height="120" rx="28" fill="#1D4ED8"/><path d="M30 42H90M60 42V88" stroke="#fff" stroke-width="8" stroke-linecap="round"/><circle cx="30" cy="42" r="10" fill="#fff"/><circle cx="90" cy="42" r="10" fill="#fff"/><circle cx="60" cy="90" r="11" fill="#fff"/><circle cx="60" cy="42" r="7" fill="#1D4ED8" stroke="#fff" stroke-width="5"/></svg>';
  function marke() {
    if (document.getElementById('tnMarke')) return;
    const st = document.createElement('style');
    st.textContent = `#tnMarke{position:fixed;right:max(.75rem,env(safe-area-inset-right));bottom:max(.75rem,env(safe-area-inset-bottom));z-index:15;
      display:flex;align-items:center;gap:.4rem;padding:.3rem .65rem .3rem .35rem;border-radius:999px;background:rgba(255,255,255,.92);
      box-shadow:0 1px 4px rgba(0,0,0,.15);font:700 .85rem/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:-.02em;
      color:#0F172A;pointer-events:none;user-select:none}
      #tnMarke b{color:#1D4ED8;font-weight:700}
      #tnMarke svg{display:block}
      body{padding-bottom:3.25rem}
      @media print{#tnMarke{display:none}body{padding-bottom:0}}`;
    document.head.appendChild(st);
    const el = document.createElement('div');
    el.id = 'tnMarke'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'TeoNet');
    el.innerHTML = `${TN_ZEICHEN}<span>Teo<b>Net</b></span>`;
    document.body.appendChild(el);
  }
  const main = () => C.main();
  const kopfWeg = () => { const k = $('#kopf'), n = $('#nav'); if (k) k.hidden = true; if (n) n.hidden = true; };

  // Edge Function „teonet“ aufrufen, Fehlertexte lesbar machen
  async function funktion(body) {
    const { data, error } = await C.sb.functions.invoke('teonet', { body });
    if (!error) { if (data?.error) throw new Error(data.error); return data; }
    let status = error.context?.status, text = '';
    try { const b = await error.context.json(); text = b.error || b.message || ''; } catch { /* leer */ }
    if (status === 404) throw new Error('Die Edge Function „teonet“ ist noch nicht eingerichtet (siehe EINRICHTUNG.md).');
    if (status === 401 && !text) throw new Error('Die Edge Function „teonet“ lehnt den Aufruf ab. In Supabase bei „teonet“ „Verify JWT“ ausschalten.');
    throw new Error(text || error.message || 'Unbekannter Fehler');
  }

  // Konto und Mitgliedschaft in dieser App
  async function status() {
    const uid = (await C.sb.auth.getUser()).data.user?.id;
    if (!uid) return { konto: null, mitglied: null };
    const [k, m] = await Promise.all([
      tn().from('konten').select('*').eq('id', uid).maybeSingle(),
      tn().from('mitgliedschaften').select('*').eq('konto_id', uid).eq('gruppe_id', C.gruppe).maybeSingle(),
    ]);
    if (k.error) throw new Error(/konten/.test(k.error.message) ? 'TeoNet ist in der Datenbank noch nicht eingerichtet (teonet.sql ausführen).' : k.error.message);
    return { konto: k.data, mitglied: m.data };
  }

  async function abmelden() { await C.sb.auth.signOut(); location.hash = ''; anmeldeSeite(); }

  // ---------------------------------------------------------------- Anmelden / Registrieren
  async function anmeldeSeite(modus = 'login', meldung = '') {
    kopfWeg();
    if (C.registrierung === false) modus = 'login';
    const reg = modus.startsWith('reg');
    let html = `<div class="anmelde karte">
      <h1>${logoHtml()} ${esc(C.appName)}</h1>
      <p class="klein" style="text-align:center;margin-top:-.5rem">mit deinem <b>TeoNet-Konto</b></p>
      ${C.registrierung === false ? '' : `<div class="tabs">
        <button id="tnLogin" class="${!reg ? 'an' : ''}">Anmelden</button>
        <button id="tnReg" class="${reg ? 'an' : ''}">Registrieren</button>
      </div>`}`;
    if (modus === 'reg') {
      html += `<p><b>Hast du schon ein TeoNet-Konto?</b></p>
        <p class="klein">Ein TeoNet-Konto gilt für alle TeoNet-Apps. Wenn du dich schon für eine andere App registriert hast, hast du schon eins.</p>
        <p><button id="tnJa" style="width:100%">Ja, ich habe schon ein TeoNet-Konto</button></p>
        <p><button id="tnNein" class="zweit" style="width:100%">Nein, neues Konto anlegen</button></p>`;
    } else if (modus === 'reg-nein') {
      html += `<form id="tnForm" autocomplete="on">
        <p class="klein" style="margin-top:0">Gib einen <b>Benutzernamen</b>, eine <b>E-Mail-Adresse</b> oder beides an. Anmelden kannst du dich später mit beidem.</p>
        <label for="tnName">Benutzername</label><input id="tnName" autocomplete="username" maxlength="30">
        <label for="tnMail">E-Mail-Adresse</label><input id="tnMail" type="email" autocomplete="email">
        <label for="tnPw">Passwort (mindestens 6 Zeichen)</label><input id="tnPw" type="password" minlength="6" required autocomplete="new-password">
        <label for="tnPw2">Passwort wiederholen</label><input id="tnPw2" type="password" minlength="6" required autocomplete="new-password">
        ${C.pflichtHtml ? `<h3 style="margin:1rem 0 .2rem">Angaben für ${esc(C.appName)}</h3>${await C.pflichtHtml('')}` : ''}
        <p style="margin-top:1rem"><button type="submit">Konto anlegen</button> <button type="button" class="zweit" id="tnZurueck">Zurück</button></p>
        <p id="tnFehler" class="fehler"></p></form>`;
    } else {
      html += `${modus === 'reg-ja' ? `<p class="klein" style="margin-top:0">Melde dich mit deinem TeoNet-Konto an. Danach gibst du deine Angaben für ${esc(C.appName)} an und beantragst den Zugang.</p>` : ''}
        <form id="tnForm" autocomplete="on">
        <label for="tnKennung">Benutzername oder E-Mail</label><input id="tnKennung" autocomplete="username" required>
        <label for="tnPw">Passwort</label><input id="tnPw" type="password" required autocomplete="current-password">
        <p style="margin-top:1rem"><button type="submit">Anmelden</button>${modus === 'reg-ja' ? ' <button type="button" class="zweit" id="tnZurueck">Zurück</button>' : ''}</p>
        <p id="tnFehler" class="fehler">${esc(meldung)}</p></form>`;
    }
    html += '</div>';
    main().innerHTML = html;
    if ($('#tnLogin')) $('#tnLogin').onclick = () => anmeldeSeite('login');
    if ($('#tnReg')) $('#tnReg').onclick = () => anmeldeSeite('reg');
    if ($('#tnJa')) $('#tnJa').onclick = () => anmeldeSeite('reg-ja');
    if ($('#tnNein')) $('#tnNein').onclick = () => anmeldeSeite('reg-nein');
    if ($('#tnZurueck')) $('#tnZurueck').onclick = () => anmeldeSeite('reg');
    const form = $('#tnForm');
    if (!form) return;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = $('#tnFehler'); f.textContent = '';
      const knopf = $('button[type=submit]', form); knopf.disabled = true;
      try {
        let erg;
        if (modus === 'reg-nein') {
          const benutzername = $('#tnName').value.trim(), email = $('#tnMail').value.trim(), pw = $('#tnPw').value;
          if (!benutzername && !email) throw new Error('Bitte einen Benutzernamen oder eine E-Mail-Adresse angeben.');
          if (pw.length < 6) throw new Error('Das Passwort muss mindestens 6 Zeichen lang sein.');
          if (pw !== $('#tnPw2').value) throw new Error('Die Passwörter stimmen nicht überein.');
          const pflichtdaten = C.pflichtLesen ? C.pflichtLesen() : {};
          erg = await funktion({ aktion: 'registrieren', benutzername, email, passwort: pw, gruppe: C.gruppe, pflichtdaten });
        } else {
          erg = await funktion({ aktion: 'anmelden', kennung: $('#tnKennung').value.trim(), passwort: $('#tnPw').value });
        }
        if (!erg?.session) throw new Error('Anmeldung nicht möglich. Bitte noch einmal versuchen.');
        const { error } = await C.sb.auth.setSession(erg.session);
        if (error) throw error;
        await C.nachAnmeldung();
      } catch (err) { f.textContent = err.message || String(err); knopf.disabled = false; }
    };
  }

  // ---------------------------------------------------------------- Angemeldet, aber noch kein Zugang zu dieser App
  async function zugangSeite(konto) {
    kopfWeg();
    main().innerHTML = `<div class="anmelde karte" style="max-width:460px">
      <h1>${logoHtml()} ${esc(C.appName)}</h1>
      <p>Hallo <b>${esc(konto?.benutzername || konto?.email || '')}</b>! Mit deinem TeoNet-Konto hast du noch keinen Zugang zu <b>${esc(C.appName)}</b>.</p>
      <form id="tnZugang">
        ${C.pflichtHtml ? await C.pflichtHtml(konto?.benutzername || '') : ''}
        <p class="klein">Nach dem Absenden bekommen die Admins von ${esc(C.appName)} deine Anfrage. Sie vergeben dir dann deine Rollen.</p>
        <p><button type="submit">Zugang beantragen</button> <button type="button" class="zweit" id="tnAus">Abmelden</button></p>
        <p id="tnFehler" class="fehler"></p></form></div>`;
    $('#tnAus').onclick = abmelden;
    $('#tnZugang').onsubmit = async (e) => {
      e.preventDefault();
      const f = $('#tnFehler'); f.textContent = '';
      try {
        const pflichtdaten = C.pflichtLesen ? C.pflichtLesen() : {};
        const { error } = await tn().rpc('zugang_beantragen', { p_gruppe: C.gruppe, p_pflichtdaten: pflichtdaten });
        if (error) throw error;
        await C.nachAnmeldung();
      } catch (err) { f.textContent = err.message || String(err); }
    };
  }

  function warteSeite(konto) {
    kopfWeg();
    main().innerHTML = `<div class="anmelde karte" style="max-width:460px">
      <h1>${logoHtml()} ${esc(C.appName)}</h1>
      <p>Hallo <b>${esc(konto?.benutzername || konto?.email || '')}</b>!</p>
      <div class="hinweis">⏳ Deine Anfrage für <b>${esc(C.appName)}</b> ist angekommen und wird von den Admins bearbeitet.
        Sobald du freigeschaltet bist, kannst du die App hier ganz normal nutzen.</div>
      <p><button id="tnNeu">Erneut prüfen</button> <button class="zweit" id="tnAus">Abmelden</button></p></div>`;
    $('#tnNeu').onclick = () => C.nachAnmeldung();
    $('#tnAus').onclick = abmelden;
  }

  // ---------------------------------------------------------------- Neues Passwort erzwingen (nach Zurücksetzen)
  function passwortSeite(konto) {
    kopfWeg();
    main().innerHTML = `<div class="anmelde karte">
      <h1>${logoHtml()} Neues Passwort</h1>
      <p>Hallo <b>${esc(konto?.benutzername || konto?.email || '')}</b>! Dein Passwort wurde zurückgesetzt. Bitte wähle jetzt ein eigenes.</p>
      <form id="tnPwForm">
        <label for="tnPw">Neues Passwort (mindestens 6 Zeichen)</label><input id="tnPw" type="password" minlength="6" required autocomplete="new-password">
        <label for="tnPw2">Wiederholen</label><input id="tnPw2" type="password" minlength="6" required autocomplete="new-password">
        <p style="margin-top:1rem"><button type="submit">Speichern</button> <button type="button" class="zweit" id="tnAus">Abmelden</button></p>
        <p id="tnFehler" class="fehler"></p></form></div>`;
    $('#tnAus').onclick = abmelden;
    $('#tnPwForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = $('#tnFehler'); f.textContent = '';
      try { await passwortSetzen($('#tnPw').value, $('#tnPw2').value); await C.nachAnmeldung(); }
      catch (err) { f.textContent = err.message || String(err); }
    };
  }

  async function passwortSetzen(a, b) {
    if (a.length < 6) throw new Error('Das Passwort muss mindestens 6 Zeichen lang sein.');
    if (a !== b) throw new Error('Die Passwörter stimmen nicht überein.');
    if (a === '000000') throw new Error('Bitte ein anderes Passwort als 000000 wählen.');
    const { error } = await C.sb.auth.updateUser({ password: a });
    if (error) throw new Error(/different|same/i.test(error.message) ? 'Das neue Passwort muss sich vom alten unterscheiden.' : error.message);
    await tn().rpc('passwort_geaendert');
  }

  // ---------------------------------------------------------------- Reiter „Konto“
  async function kontoSeite() {
    const { konto } = await status();
    const uid = konto?.id;
    const { data: mits } = await tn().from('mitgliedschaften').select('gruppe_id, rollen, status, gruppen(name, url, rollen, sortierung)').eq('konto_id', uid);
    const liste = (mits || []).sort((a, b) => (a.gruppen?.sortierung ?? 0) - (b.gruppen?.sortierung ?? 0));
    const rollenText = (m) => {
      if (m.status === 'beantragt') return '<span class="chip vielleicht">Anfrage wird bearbeitet</span>';
      if (!m.rollen?.length) return '<span class="klein">keine Rolle</span>';
      const namen = Object.fromEntries((m.gruppen?.rollen || []).map((r) => [r.id, r.name]));
      return m.rollen.map((r) => `<span class="chip">${esc(namen[r] || r)}</span>`).join(' ');
    };
    main().innerHTML = `<h1>TeoNet-Konto</h1>
      <p class="klein">Dein TeoNet-Konto gilt für alle TeoNet-Apps. Änderungen hier gelten überall.</p>
      <h2>Anmeldedaten</h2>
      <div class="karte"><form id="tnDaten">
        <p class="klein" style="margin-top:0">Anmelden kannst du dich mit dem Benutzernamen <b>oder</b> der E-Mail-Adresse. Mindestens eins von beiden muss bleiben.</p>
        <div class="raster">
          <div><label for="tnName">Benutzername</label><input id="tnName" value="${esc(konto?.benutzername || '')}" maxlength="30" autocomplete="username"></div>
          <div><label for="tnMail">E-Mail-Adresse</label><input id="tnMail" type="email" value="${esc(konto?.email || '')}" autocomplete="email"></div>
        </div>
        <p class="klein">Die E-Mail-Adresse hier ist für die Anmeldung (und bei Superadmins für TeoNet-Meldungen). Für Benachrichtigungen einer App gibt es im jeweiligen Profil eine eigene Adresse.</p>
        <p><button type="submit">Speichern</button></p></form></div>
      <h2>Passwort ändern</h2>
      <div class="karte"><form id="tnPwForm" class="raster">
        <div><label for="tnPw">Neues Passwort (mindestens 6 Zeichen)</label><input id="tnPw" type="password" minlength="6" required autocomplete="new-password"></div>
        <div><label for="tnPw2">Wiederholen</label><input id="tnPw2" type="password" minlength="6" required autocomplete="new-password"></div>
        <div><button type="submit">Passwort ändern</button></div></form></div>
      <h2>Meine Gruppen</h2>
      <div class="karte">${liste.length ? `<table><thead><tr><th>App</th><th>Rollen</th></tr></thead><tbody>
        ${liste.map((m) => `<tr><td><b>${m.gruppen?.url && m.gruppe_id !== C.gruppe ? `<a href="${esc(m.gruppen.url)}" target="_blank" rel="noopener">${esc(m.gruppen?.name || m.gruppe_id)}</a>` : esc(m.gruppen?.name || m.gruppe_id)}</b>
          ${m.gruppe_id === C.gruppe ? ' <span class="klein">(diese App)</span>' : ''}</td><td>${rollenText(m)}</td></tr>`).join('')}
        </tbody></table>` : '<p class="leer">Noch keine.</p>'}</div>`;
    $('#tnDaten').onsubmit = async (e) => {
      e.preventDefault();
      const benutzername = $('#tnName').value.trim(), email = $('#tnMail').value.trim();
      if (!benutzername && !email) return zeigeToast('Ein Benutzername oder eine E-Mail-Adresse muss bleiben.', 4000);
      try { await funktion({ aktion: 'konto_aendern', benutzername, email }); zeigeToast('Gespeichert'); await kontoSeite(); }
      catch (err) { zeigeToast('Fehler: ' + (err.message || err), 5000); }
    };
    $('#tnPwForm').onsubmit = async (e) => {
      e.preventDefault();
      try { await passwortSetzen($('#tnPw').value, $('#tnPw2').value); e.target.reset(); zeigeToast('Passwort geändert'); }
      catch (err) { zeigeToast('Fehler: ' + (err.message || err), 5000); }
    };
  }

  // ---------------------------------------------------------------- TeoNet-Popups beim Öffnen
  async function nachrichten(zeigeModal) {
    const uid = (await C.sb.auth.getUser()).data.user?.id;
    if (!uid) return;
    const { data } = await tn().from('teonet_nachrichten').select('id, text, erstellt, gruppe_id')
      .eq('empfaenger', uid).eq('gelesen', false).or(`gruppe_id.is.null,gruppe_id.eq.${C.gruppe}`).order('erstellt');
    if (!data?.length) return;
    await zeigeModal('TeoNet-Nachrichten', `<ul class="liste">${data.map((n) => `<li>${esc(n.text)}
      <div class="klein">${new Date(n.erstellt).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' })}</div></li>`).join('')}</ul>`);
    await tn().from('teonet_nachrichten').update({ gelesen: true }).in('id', data.map((n) => n.id));
  }

  return { init, marke, logoHtml, status, anmeldeSeite, zugangSeite, warteSeite, passwortSeite, kontoSeite, nachrichten, abmelden, funktion };
})();
