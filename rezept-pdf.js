/* PDF-Erstellung für das Kochbuch (pdf-lib) – Aufbau wie im Word-Dokument „Teos Kochbuch“:
   Rezeptseite: Titel fett unterstrichen, „Zutaten“ (unterstrichen) mit Tabelle Menge | Zutat, „Zubereitung“ als nummerierte Liste.
   Sammel-PDF: Titelseite, Inhaltsverzeichnis, (Kategorie-Seiten), Rezepte; Fußzeile mit Buchtitel und Seitenzahl. */
'use strict';
(function () {
  const MM = 72 / 25.4;
  const A4 = [210 * MM, 297 * MM];
  const RAND = 25 * MM;
  const BREITE = A4[0] - 2 * RAND;
  const BLAU = [0x44 / 255, 0x72 / 255, 0xc4 / 255];

  // Zeichen, die die Standardschrift nicht kennt, ersetzen
  const ERSATZ = { '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅕': '1/5', ' ': ' ', ' ': ' ', ' ': ' ',
    '−': '-', '‐': '-', '‑': '-', '≈': 'ca. ', '✓': 'x', '→': '->', '\t': ' ' };
  function sauber(font, t) {
    let erg = '';
    for (const z of String(t ?? '')) {
      const e = ERSATZ[z] ?? z;
      try { font.encodeText(e); erg += e; } catch (x) { erg += '?'; }
    }
    return erg;
  }

  function umbrechen(font, groesse, text, breite) {
    const zeilen = [];
    for (const absatz of sauber(font, text).split('\n')) {
      const woerter = absatz.split(/ +/);
      let z = '';
      for (const w of woerter) {
        const versuch = z ? z + ' ' + w : w;
        if (font.widthOfTextAtSize(versuch, groesse) <= breite) { z = versuch; continue; }
        if (z) zeilen.push(z);
        // überlanges Wort hart trennen
        let rest = w;
        while (font.widthOfTextAtSize(rest, groesse) > breite) {
          let n = rest.length;
          while (n > 1 && font.widthOfTextAtSize(rest.slice(0, n), groesse) > breite) n--;
          zeilen.push(rest.slice(0, n)); rest = rest.slice(n);
        }
        z = rest;
      }
      zeilen.push(z);
    }
    return zeilen;
  }

  const roemisch = (n) => {
    const t = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = '';
    for (const [w, z] of t) while (n >= w) { s += z; n -= w; }
    return s;
  };

  async function neu(PDFLib) {
    const doc = await PDFLib.PDFDocument.create();
    const f = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    const fb = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const schwarz = PDFLib.rgb(0, 0, 0);
    const ctx = { PDFLib, doc, f, fb, schwarz, seite: null, y: 0, inhaltSeiten: [] };
    ctx.neueSeite = () => { ctx.seite = doc.addPage(A4); ctx.y = A4[1] - RAND; ctx.inhaltSeiten.push(ctx.seite); return ctx.seite; };
    ctx.platz = (h) => { if (ctx.y - h < RAND + 14) { ctx.neueSeite(); return true; } return false; };
    ctx.text = (t, x, y, font, groesse, farbe) => ctx.seite.drawText(sauber(font, t), { x, y, size: groesse, font, color: farbe || schwarz });
    ctx.unterstrichen = (t, x, y, font, groesse, farbe) => {
      const s = sauber(font, t);
      ctx.seite.drawText(s, { x, y, size: groesse, font, color: farbe || schwarz });
      ctx.seite.drawLine({ start: { x, y: y - groesse * 0.14 }, end: { x: x + font.widthOfTextAtSize(s, groesse), y: y - groesse * 0.14 },
        thickness: Math.max(0.6, groesse / 16), color: farbe || schwarz });
    };
    return ctx;
  }

  // ---------------------------------------------------------- eine Rezeptseite (fängt auf einer neuen Seite an)
  function rezeptZeichnen(ctx, r) {
    const { f, fb, PDFLib } = ctx;
    ctx.neueSeite();
    const startSeite = ctx.seite;
    // Titel
    for (const z of umbrechen(fb, 14, r.titel, BREITE)) { ctx.y -= 16; ctx.unterstrichen(z, RAND, ctx.y, fb, 14); }
    ctx.y -= 12;
    // Zutaten
    const zut = (r.zutaten || []);
    if (zut.length || r.portionen) {
      ctx.platz(40);
      ctx.y -= 13; ctx.unterstrichen('Zutaten', RAND, ctx.y, f, 11); ctx.y -= 8;
      if (r.portionen) { ctx.y -= 11; ctx.text(r.portionen, RAND, ctx.y, f, 9.5); ctx.y -= 5; }
      if (zut.length) tabelle(ctx, zut);
      ctx.y -= 16;
    }
    // Zubereitung
    const schritte = (r.zubereitung || []).filter((s) => String(s).trim());
    if (schritte.length) {
      ctx.platz(40);
      ctx.y -= 13; ctx.unterstrichen('Zubereitung', RAND, ctx.y, f, 11); ctx.y -= 10;
      const einzug = 30, groesse = 9.5, zh = 12.2;
      schritte.forEach((s, i) => {
        const zeilen = umbrechen(f, groesse, s, BREITE - einzug);
        zeilen.forEach((z, j) => {
          if (ctx.platz(zh)) ctx.y -= 4;
          ctx.y -= zh;
          if (j === 0) { const nr = `${i + 1}.`; ctx.text(nr, RAND + 22 - f.widthOfTextAtSize(nr, groesse), ctx.y, f, groesse); }
          ctx.text(z, RAND + einzug, ctx.y, f, groesse);
        });
        ctx.y -= 1.5;
      });
    }
    // Notizen und Quelle
    if (r.notizen && String(r.notizen).trim()) {
      ctx.y -= 14; ctx.platz(40);
      ctx.y -= 13; ctx.unterstrichen('Notizen', RAND, ctx.y, f, 11); ctx.y -= 4;
      for (const z of umbrechen(f, 9.5, r.notizen, BREITE)) { ctx.platz(12.2); ctx.y -= 12.2; ctx.text(z, RAND, ctx.y, f, 9.5); }
    }
    if (r.quelle && String(r.quelle).trim()) {
      ctx.y -= 10;
      for (const z of umbrechen(f, 8.5, 'Quelle: ' + r.quelle, BREITE)) { ctx.platz(11); ctx.y -= 11; ctx.text(z, RAND, ctx.y, f, 8.5, PDFLib.rgb(0.35, 0.35, 0.38)); }
    }
    return startSeite;
  }

  function tabelle(ctx, zeilen) {
    const { f, fb, PDFLib } = ctx;
    const g = 9, zh = 11.3, pad = 3;
    const sp1 = BREITE / 2, x0 = RAND, x1 = RAND + sp1, x2 = RAND + BREITE;
    const linie = (y, dick) => ctx.seite.drawLine({ start: { x: x0, y }, end: { x: x2, y }, thickness: dick || 0.6, color: PDFLib.rgb(0.55, 0.55, 0.58) });
    const senkrecht = (oben, unten, mitte) => {
      const farbe = PDFLib.rgb(0.55, 0.55, 0.58);
      ctx.seite.drawLine({ start: { x: x0, y: oben }, end: { x: x0, y: unten }, thickness: 0.6, color: farbe });
      ctx.seite.drawLine({ start: { x: x2, y: oben }, end: { x: x2, y: unten }, thickness: 0.6, color: farbe });
      if (mitte) ctx.seite.drawLine({ start: { x: x1, y: oben }, end: { x: x1, y: unten }, thickness: 0.6, color: farbe });
    };
    const kopf = () => {
      const oben = ctx.y;
      linie(oben);
      ctx.y -= zh + 1;
      ctx.text('Menge', x0 + pad, ctx.y + 3, fb, g); ctx.text('Zutat', x1 + pad, ctx.y + 3, fb, g);
      senkrecht(oben, ctx.y, true);
      linie(ctx.y, 1.2);
    };
    ctx.platz(zh * 3); kopf();
    for (const z of zeilen) {
      const abschnitt = z.abschnitt !== undefined && z.abschnitt !== null;
      const links = abschnitt ? [] : umbrechen(fb, g, z.menge || '', sp1 - 2 * pad);
      const rechts = abschnitt ? umbrechen(fb, g, z.abschnitt, BREITE - 2 * pad) : umbrechen(f, g, z.zutat || '', sp1 - 2 * pad);
      const n = Math.max(1, links.length, rechts.length);
      const h = n * (zh - 1.5) + 1.5;
      if (ctx.y - h < RAND + 14) { ctx.neueSeite(); kopf(); }
      const oben = ctx.y;
      if (abschnitt) {
        rechts.forEach((t, i) => ctx.text(t, x0 + (BREITE - fb.widthOfTextAtSize(t, g)) / 2, oben - (i + 1) * (zh - 1.5) + 1, fb, g));
      } else {
        links.forEach((t, i) => ctx.text(t, x0 + pad, oben - (i + 1) * (zh - 1.5) + 1, fb, g));
        rechts.forEach((t, i) => ctx.text(t, x1 + pad, oben - (i + 1) * (zh - 1.5) + 1, f, g));
      }
      ctx.y -= h;
      senkrecht(oben, ctx.y, !abschnitt);
      linie(ctx.y);
    }
  }

  function fusszeilen(ctx, titel, ab, nummer) {
    const { doc, f } = ctx;
    const seiten = doc.getPages();
    seiten.forEach((s, i) => {
      if (i < ab) return;
      const nr = nummer(i);
      if (nr === null) return;
      s.drawText(sauber(f, titel), { x: RAND, y: RAND - 22, size: 8.5, font: f, color: ctx.schwarz });
      const t = String(nr);
      s.drawText(t, { x: A4[0] - RAND - f.widthOfTextAtSize(t, 8.5), y: RAND - 22, size: 8.5, font: f, color: ctx.schwarz });
    });
  }

  // ---------------------------------------------------------- einzelnes Rezept
  async function rezeptPdf(PDFLib, r, buchTitel) {
    const ctx = await neu(PDFLib);
    rezeptZeichnen(ctx, r);
    fusszeilen(ctx, buchTitel, 0, (i) => i + 1);
    ctx.doc.setTitle(r.titel); ctx.doc.setCreator(buchTitel);
    return ctx.doc.save();
  }

  // ---------------------------------------------------------- Sammlung (Liste oder ganzes Buch)
  // abschnitte: [{ titel: 'Hauptspeisen' | null, rezepte: [...] }] – titel null = ohne Kategorie-Seite
  async function sammelPdf(PDFLib, { titel, untertitel, buchTitel, abschnitte }) {
    const ctx = await neu(PDFLib);
    const { f, fb, doc } = ctx;
    const eintraege = [];   // { text, ebene, seite }
    for (const a of abschnitte) {
      if (a.titel) {
        ctx.neueSeite();
        const t = sauber(fb, a.titel), gr = 22;
        ctx.unterstrichen(t, (A4[0] - fb.widthOfTextAtSize(t, gr)) / 2, A4[1] - RAND - 22, fb, gr);
        eintraege.push({ text: a.titel, ebene: 0, seite: ctx.seite });
      }
      for (const r of a.rezepte) {
        const s = rezeptZeichnen(ctx, r);
        eintraege.push({ text: r.titel, ebene: a.titel ? 1 : 0, seite: s });
      }
    }
    const inhalt = doc.getPages();
    const nrVon = (seite) => inhalt.indexOf(seite) + 1;
    // Inhaltsverzeichnis (vorne einfügen)
    const zh = 15.5, proSeite = Math.floor((A4[1] - 2 * RAND - 60) / zh);
    const vzSeiten = Math.max(1, Math.ceil(eintraege.length / proSeite));
    for (let v = 0; v < vzSeiten; v++) {
      const s = doc.insertPage(v, A4);
      let y = A4[1] - RAND;
      if (v === 0) {
        const t = 'Inhaltsverzeichnis', gr = 22;
        y -= 22;
        s.drawText(t, { x: (A4[0] - fb.widthOfTextAtSize(t, gr)) / 2, y, size: gr, font: fb });
        s.drawLine({ start: { x: (A4[0] - fb.widthOfTextAtSize(t, gr)) / 2, y: y - 3 }, end: { x: (A4[0] + fb.widthOfTextAtSize(t, gr)) / 2, y: y - 3 }, thickness: 1.3 });
        y -= 16;
      }
      for (const e of eintraege.slice(v * proSeite, (v + 1) * proSeite)) {
        y -= zh;
        const x = RAND + (e.ebene ? 12 : 0), gr = 9.5;
        const nr = String(nrVon(e.seite));
        const nrB = f.widthOfTextAtSize(nr, gr);
        let t = sauber(f, e.text);
        const max = A4[0] - RAND - nrB - 20 - x;
        while (f.widthOfTextAtSize(t, gr) > max && t.length > 3) t = t.slice(0, -2) + '…';
        s.drawText(t, { x, y, size: gr, font: f });
        const punkteVon = x + f.widthOfTextAtSize(t, gr) + 3, punkteBis = A4[0] - RAND - nrB - 3;
        const pB = f.widthOfTextAtSize('.', gr);
        const n = Math.max(0, Math.floor((punkteBis - punkteVon) / pB));
        if (n) s.drawText('.'.repeat(n), { x: punkteBis - n * pB, y, size: gr, font: f });
        s.drawText(nr, { x: A4[0] - RAND - nrB, y, size: gr, font: f });
      }
    }
    // Titelseite
    const tsS = doc.insertPage(0, A4);
    const tt = sauber(f, (titel || buchTitel).toUpperCase()), tg = 28;
    const tz = umbrechen(f, tg, tt, BREITE);
    let ty = A4[1] * 0.62;
    tz.forEach((z) => { tsS.drawText(z, { x: RAND, y: ty, size: tg, font: f, color: ctx.PDFLib.rgb(...BLAU) }); ty -= tg * 1.2; });
    if (untertitel) tsS.drawText(sauber(f, untertitel), { x: RAND, y: ty - 6, size: 11, font: f, color: ctx.PDFLib.rgb(0.35, 0.35, 0.38) });
    // Fußzeilen: Verzeichnis römisch, Inhalt ab 1
    fusszeilen(ctx, buchTitel, 1, (i) => (i <= vzSeiten ? roemisch(i) : i - vzSeiten));
    doc.setTitle(titel || buchTitel); doc.setCreator(buchTitel);
    return doc.save();
  }

  window.RezeptPdf = { rezeptPdf, sammelPdf };
})();
