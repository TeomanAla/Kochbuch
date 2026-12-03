/* Word-Import (.docx) für das Kochbuch – ohne Zusatzbibliothek (ZIP über DecompressionStream, XML über DOMParser).
   Erwarteter Aufbau (wie „Teos Kochbuch“):
     Überschrift 1  = Kategorie
     Überschrift 2  = Rezept           (gibt es darunter Überschrift 3, ist Überschrift 2 eine Subkategorie und Überschrift 3 das Rezept)
     „Zutaten“      = Absatz, danach eine Tabelle Menge | Zutat (Kopfzeile wird erkannt, verbundene Zeile = Abschnitt, z. B. „Füllung“)
     „Zubereitung“  = Absatz, danach die Schritte (Liste oder einzelne Absätze)
     Absätze wie „Für 12 Portionen“ = Portionen; „Tags: …“ = Tags; sonstiger Text = Notizen */
'use strict';
(function () {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

  // ---------------------------------------------------------- ZIP lesen
  async function zipDateien(buffer, gesucht) {
    const dv = new DataView(buffer), u8 = new Uint8Array(buffer);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Das ist keine gültige Word-Datei (.docx).');
    const anzahl = dv.getUint16(eocd + 10, true);
    let pos = dv.getUint32(eocd + 16, true);
    const erg = {};
    const dec = new TextDecoder();
    for (let n = 0; n < anzahl; n++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      const methode = dv.getUint16(pos + 10, true);
      const groesse = dv.getUint32(pos + 20, true);
      const nameLen = dv.getUint16(pos + 28, true), extraLen = dv.getUint16(pos + 30, true), kommLen = dv.getUint16(pos + 32, true);
      const lokal = dv.getUint32(pos + 42, true);
      const name = dec.decode(u8.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + kommLen;
      if (!gesucht.includes(name)) continue;
      const lNameLen = dv.getUint16(lokal + 26, true), lExtraLen = dv.getUint16(lokal + 28, true);
      const daten = u8.subarray(lokal + 30 + lNameLen + lExtraLen, lokal + 30 + lNameLen + lExtraLen + groesse);
      let roh;
      if (methode === 0) roh = daten;
      else if (methode === 8) {
        if (typeof DecompressionStream === 'undefined') throw new Error('Dieser Browser kann Word-Dateien nicht entpacken. Bitte einen aktuellen Browser verwenden.');
        const strom = new Blob([daten]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        roh = new Uint8Array(await new Response(strom).arrayBuffer());
      } else throw new Error('Unbekannte Komprimierung in der Word-Datei.');
      erg[name] = dec.decode(roh);
    }
    return erg;
  }

  // ---------------------------------------------------------- Word-XML
  const kinder = (el, name) => [...el.childNodes].filter((k) => k.namespaceURI === W && k.localName === name);
  const kind = (el, name) => kinder(el, name)[0] || null;
  const attr = (el, name) => (el ? el.getAttributeNS(W, name) ?? el.getAttribute('w:' + name) : null);
  function text(el) {
    let t = '';
    const lauf = (n) => {
      for (const k of n.childNodes) {
        if (k.namespaceURI !== W) continue;
        if (k.localName === 't') t += k.textContent;
        else if (k.localName === 'tab') t += ' ';
        else if (k.localName === 'br' || k.localName === 'cr') t += ' ';
        else if (k.localName === 'noBreakHyphen') t += '-';
        else if (['delText', 'instrText', 'fldChar'].includes(k.localName)) continue;
        else lauf(k);
      }
    };
    lauf(el);
    return t.replace(/\s+/g, ' ').trim();
  }

  function stilArt(stilName) {
    const n = (stilName || '').toLowerCase().replace(/\s+/g, ' ');
    const m = /^(heading|überschrift|berschrift) ?([1-6])$/.exec(n);
    return m ? 'h' + m[2] : n;
  }

  function lesen(dokXml, stileXml) {
    const p = new DOMParser();
    const stile = {};
    if (stileXml) {
      const sd = p.parseFromString(stileXml, 'application/xml');
      for (const s of sd.getElementsByTagNameNS(W, 'style')) {
        const id = attr(s, 'styleId'), nm = kind(s, 'name');
        if (id) stile[id] = attr(nm, 'val') || id;
      }
    }
    const doc = p.parseFromString(dokXml, 'application/xml');
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    if (!body) throw new Error('Die Word-Datei hat keinen lesbaren Inhalt.');
    const bloecke = [];
    for (const el of body.childNodes) {
      if (el.namespaceURI !== W) continue;
      if (el.localName === 'p') {
        const ppr = kind(el, 'pPr');
        const sid = attr(kind(ppr || el, 'pStyle'), 'val');
        const liste = !!(ppr && kind(ppr, 'numPr'));
        bloecke.push({ art: 'p', stil: stilArt(stile[sid] || sid || ''), liste, text: text(el) });
      } else if (el.localName === 'tbl') {
        const zeilen = kinder(el, 'tr').map((tr) => kinder(tr, 'tc').map((tc) => ({
          text: kinder(tc, 'p').map(text).filter(Boolean).join(' '),
          spanne: Number(attr(kind(kind(tc, 'tcPr') || tc, 'gridSpan'), 'val')) || 1,
        })));
        bloecke.push({ art: 'tabelle', zeilen });
      } else if (el.localName === 'sdt') {
        // Inhaltsverzeichnis o. ä. – überspringen
      }
    }
    return bloecke;
  }

  const istKopf = (z) => z.length >= 2 && /^menge$/i.test(z[0].text) && /^zutat(en)?$/i.test(z[1].text);

  function zutatenAusTabelle(zeilen) {
    const erg = [];
    zeilen.forEach((z, i) => {
      if (i === 0 && istKopf(z)) return;
      const zellen = z.filter((c) => c.text !== '' || c.spanne > 1 || z.length > 1);
      if (z.length === 1 || (z.length >= 1 && z[0].spanne >= 2)) {
        const t = z.map((c) => c.text).filter(Boolean)[0] || '';
        if (t) erg.push({ abschnitt: t });
        else erg.push({ menge: '', zutat: '' });
        return;
      }
      const menge = (zellen[0]?.text || '').trim(), zutat = z.slice(1).map((c) => c.text).filter(Boolean).join(' ').trim();
      if (!menge && !zutat) { erg.push({ menge: '', zutat: '' }); return; }
      erg.push({ menge, zutat });
    });
    // Leerzeilen am Ende weg
    while (erg.length && !erg.at(-1).abschnitt && !erg.at(-1).menge && !erg.at(-1).zutat) erg.pop();
    return erg;
  }

  function rezepteAusBloecken(bloecke) {
    const rezepte = [], warnungen = [];
    let kat = '', sub = '', r = null, modus = '';
    const hats = bloecke.filter((b) => b.art === 'p').map((b) => b.stil);
    const mitH3 = hats.includes('h3');
    const neu = (titel) => {
      r = { titel, kategorie: kat, subkategorie: sub, portionen: '', zutaten: [], zubereitung: [], notizen: '', tags: [] };
      rezepte.push(r); modus = '';
    };
    bloecke.forEach((b, i) => {
      if (b.art === 'tabelle') {
        if (!r) { warnungen.push('Eine Tabelle steht vor dem ersten Rezept und wurde übersprungen.'); return; }
        r.zutaten.push(...zutatenAusTabelle(b.zeilen));
        return;
      }
      const t = b.text;
      if (!t) return;
      if (/^inhaltsverzeichnis$/i.test(t) || b.stil.startsWith('toc') || b.stil.startsWith('verzeichnis')) return;
      if (b.stil === 'h1') { kat = t; sub = ''; r = null; return; }
      if (b.stil === 'h2') {
        // Überschrift 2 ist Subkategorie, wenn bis zur nächsten Überschrift 1/2 eine Überschrift 3 folgt
        if (mitH3) {
          const rest = bloecke.slice(i + 1);
          const naechste = rest.find((x) => x.art === 'p' && ['h1', 'h2', 'h3'].includes(x.stil));
          if (naechste && naechste.stil === 'h3') { sub = t; r = null; return; }
        }
        neu(t); return;
      }
      if (b.stil === 'h3') { neu(t); return; }
      if (!r) return;   // Text vor dem ersten Rezept (Titelseite) ignorieren
      if (/^zutaten:?$/i.test(t)) { modus = 'zutaten'; return; }
      if (/^zubereitung:?$/i.test(t)) { modus = 'zubereitung'; return; }
      if (/^(notiz|notizen|tipp|tipps|hinweis):?$/i.test(t)) { modus = 'notizen'; return; }
      const tg = /^tags?\s*:\s*(.+)$/i.exec(t);
      if (tg) { r.tags.push(...tg[1].split(/[,;]/).map((x) => x.trim().replace(/^#/, '')).filter(Boolean)); return; }
      if (/portion|stück|personen|blech|form\b/i.test(t) && t.length < 60 && modus !== 'zubereitung') { r.portionen = t; return; }
      if (modus === 'zubereitung') { r.zubereitung.push(t.replace(/^\d+[.)]\s+/, '')); return; }
      if (modus === 'zutaten' && b.liste) { r.zutaten.push({ menge: '', zutat: t }); return; }
      r.notizen = (r.notizen ? r.notizen + '\n' : '') + t;
    });
    rezepte.forEach((x) => {
      if (!x.zutaten.length) warnungen.push(`„${x.titel}“: keine Zutaten-Tabelle gefunden.`);
      if (!x.zubereitung.length) warnungen.push(`„${x.titel}“: keine Zubereitungsschritte gefunden.`);
    });
    return { rezepte, warnungen };
  }

  async function lesenDocx(datei) {
    const buf = await datei.arrayBuffer();
    const d = await zipDateien(buf, ['word/document.xml', 'word/styles.xml']);
    if (!d['word/document.xml']) throw new Error('In der Datei fehlt der Word-Inhalt (word/document.xml).');
    return rezepteAusBloecken(lesen(d['word/document.xml'], d['word/styles.xml']));
  }

  window.DocxImport = { lesenDocx, _intern: { zipDateien, lesen, rezepteAusBloecken } };
})();
