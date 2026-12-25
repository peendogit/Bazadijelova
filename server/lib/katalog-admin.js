// Uređivanje marki, modela i generacija iz admina.
// Sve što admin izmijeni dobije rucno = true, pa ga ponovni seed (katalog-generacija.js) ne gazi.
// Slug se pri izmjeni ne mijenja, da stari linkovi i dijelovi ostanu ispravni.
// Obrisano se upisuje u katalog_iskljuceno, da ga seed ne vrati.
import { slugify } from './util.js';
import { slugGeneracije } from './generacije.js';
import { kljucIskljucenja } from './katalog-generacija.js';

const greska = (poruka, status = 400) => Object.assign(new Error(poruka), { status });
const tekst = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const MAX_GODINA = () => new Date().getFullYear() + 2;

function godina(v, polje, obavezna) {
  const s = tekst(v);
  if (!s) {
    if (obavezna) throw greska(`Upišite ${polje}.`);
    return null;
  }
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1900 || n > MAX_GODINA()) throw greska(`${polje[0].toUpperCase()}${polje.slice(1)} mora biti godina od 1900 do ${MAX_GODINA()}.`);
  return n;
}

export function naziv(v, max = 80) {
  const s = tekst(v);
  if (!s || s.length > max || !slugify(s)) throw greska(`Upišite naziv do ${max} znakova.`);
  return s;
}

// Polja generacije iz forme: provjera i čišćenje
export function poljaGeneracije(b = {}) {
  const od = godina(b.od_god, 'godinu od', true);
  const doG = godina(b.do_god, 'godinu do', false);
  if (doG !== null && doG < od) throw greska('Godina do ne može biti prije godine od.');
  const kod = tekst(b.kod).slice(0, 40) || null;
  const nazivi = [...new Set((Array.isArray(b.nazivi_izvora) ? b.nazivi_izvora : String(b.nazivi_izvora ?? '').split(','))
    .map(tekst).filter(Boolean))];
  if (nazivi.length > 30 || nazivi.some((n) => n.length > 60)) throw greska('Najviše 30 naziva iz programa, svaki do 60 znakova.');
  return { naziv: naziv(b.naziv), kod, od_god: od, do_god: doG, nazivi_izvora: nazivi, provjeriti: b.provjeriti === true };
}

const id = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

async function jedan(db, sql, p, poruka) {
  const { rows: [x] } = await db.query(sql, p);
  if (!x) throw greska(poruka, 404);
  return x;
}

async function slobodanSlug(db, modelId, slug, bezId = null) {
  let s = slug, i = 2;
  for (;;) {
    const { rows } = await db.query('SELECT id FROM generacije WHERE model_id = $1 AND slug = $2 AND id IS DISTINCT FROM $3', [modelId, s, bezId]);
    if (!rows.length) return s;
    s = `${slug}-${i++}`;
  }
}

// Dvije generacije istog naziva u jednom modelu zbunjuju kupca i uparivanje
async function provjeriNaziv(db, modelId, ime, bezId = null) {
  const { rows } = await db.query('SELECT id, naziv FROM generacije WHERE model_id = $1 AND id IS DISTINCT FROM $2', [modelId, bezId]);
  if (rows.some((x) => slugify(x.naziv) === slugify(ime))) throw greska(`Generacija „${ime}“ već postoji u ovom modelu.`, 409);
}

async function marka(db, b) {
  if (b.id) {
    const m = await jedan(db, 'SELECT id, naziv, slug FROM marke WHERE id = $1', [id(b.id)], 'Marka ne postoji.');
    if (b.obrisi) {
      const { rows: [u] } = await db.query(`SELECT
          (SELECT COUNT(*)::int FROM modeli WHERE marka_id = $1) modela,
          (SELECT COUNT(*)::int FROM dijelovi WHERE marka_id = $1) dijelova,
          (SELECT COUNT(*)::int FROM zahtjevi WHERE marka_id = $1) zahtjeva`, [m.id]);
      if (u.modela) throw greska(`Marka ima ${u.modela} modela. Prvo obrišite modele.`, 409);
      if (u.dijelova || u.zahtjeva) throw greska('Na marku su vezani dijelovi ili zahtjevi kupaca, pa se ne može obrisati. Promijenite joj naziv.', 409);
      await db.query('INSERT INTO katalog_iskljuceno (kljuc) VALUES ($1) ON CONFLICT DO NOTHING', [kljucIskljucenja.marka(m.slug)]);
      await db.query('DELETE FROM marke WHERE id = $1', [m.id]);
      return { obrisano: m.id };
    }
    const ime = naziv(b.naziv, 60);
    const { rows: [x] } = await db.query('UPDATE marke SET naziv = $2 WHERE id = $1 RETURNING *', [m.id, ime]);
    return x;
  }
  const ime = naziv(b.naziv, 60);
  const slug = slugify(ime);
  const { rows: [x] } = await db.query('INSERT INTO marke (naziv, slug) VALUES ($1,$2) ON CONFLICT (slug) DO NOTHING RETURNING *', [ime, slug]);
  if (!x) throw greska('Marka s tim nazivom već postoji.', 409);
  await db.query('DELETE FROM katalog_iskljuceno WHERE kljuc = $1', [kljucIskljucenja.marka(slug)]);
  return x;
}

async function model(db, b) {
  if (b.id) {
    const mo = await jedan(db, `SELECT mo.id, mo.naziv, mo.slug, m.slug marka_slug FROM modeli mo JOIN marke m ON m.id = mo.marka_id
      WHERE mo.id = $1`, [id(b.id)], 'Model ne postoji.');
    if (b.obrisi) {
      const { rows: [u] } = await db.query('SELECT COUNT(*)::int n FROM generacije WHERE model_id = $1', [mo.id]);
      if (u.n) throw greska(`Model ima ${u.n} generacija. Prvo obrišite ili premjestite generacije.`, 409);
      await db.query('INSERT INTO katalog_iskljuceno (kljuc) VALUES ($1) ON CONFLICT DO NOTHING', [kljucIskljucenja.model(mo.marka_slug, mo.slug)]);
      await db.query('DELETE FROM modeli WHERE id = $1', [mo.id]);
      return { obrisano: mo.id };
    }
    const ime = naziv(b.naziv);
    const { rows: [x] } = await db.query('UPDATE modeli SET naziv = $2, rucno = true WHERE id = $1 RETURNING *', [mo.id, ime]);
    return x;
  }
  const m = await jedan(db, 'SELECT id, slug FROM marke WHERE id = $1', [id(b.marka_id)], 'Izaberite marku.');
  const ime = naziv(b.naziv);
  const slug = slugify(ime);
  const { rows: [x] } = await db.query(
    'INSERT INTO modeli (marka_id, naziv, slug, rucno) VALUES ($1,$2,$3,true) ON CONFLICT (marka_id, slug) DO NOTHING RETURNING *',
    [m.id, ime, slug]);
  if (!x) throw greska('Model s tim nazivom već postoji u ovoj marki.', 409);
  await db.query('DELETE FROM katalog_iskljuceno WHERE kljuc = $1', [kljucIskljucenja.model(m.slug, slug)]);
  return x;
}

async function generacija(db, b) {
  if (b.id) {
    const g = await jedan(db, `SELECT g.id, g.model_id, g.slug, g.kljuc_liste, mo.marka_id FROM generacije g
      JOIN modeli mo ON mo.id = g.model_id WHERE g.id = $1`, [id(b.id)], 'Generacija ne postoji.');
    if (b.obrisi) {
      const { rows: [u] } = await db.query(`SELECT
          (SELECT COUNT(*)::int FROM dijelovi WHERE generacija_id = $1) dijelova,
          (SELECT COUNT(*)::int FROM zahtjevi WHERE generacija_id = $1) zahtjeva`, [g.id]);
      if (u.dijelova || u.zahtjeva) {
        throw greska(`Na generaciju je vezano ${u.dijelova} dijelova i ${u.zahtjeva} zahtjeva kupaca, pa se ne može obrisati. Ispravite joj podatke ili je premjestite.`, 409);
      }
      if (g.kljuc_liste) await db.query('INSERT INTO katalog_iskljuceno (kljuc) VALUES ($1) ON CONFLICT DO NOTHING', [kljucIskljucenja.generacija(g.kljuc_liste)]);
      await db.query('DELETE FROM generacije WHERE id = $1', [g.id]);
      return { obrisano: g.id };
    }
    if (b.vrati_listu) {
      // seed opet preuzima ovu generaciju iz liste
      const { rows: [x] } = await db.query('UPDATE generacije SET rucno = false WHERE id = $1 RETURNING *', [g.id]);
      return x;
    }
    const p = poljaGeneracije(b);
    let modelId = g.model_id;
    if (b.model_id != null && id(b.model_id) !== g.model_id) {
      const cilj = await jedan(db, 'SELECT id, marka_id FROM modeli WHERE id = $1', [id(b.model_id)], 'Izabrani model ne postoji.');
      if (cilj.marka_id !== g.marka_id) throw greska('Generacija se može premjestiti samo u model iste marke.');
      modelId = cilj.id;
    }
    await provjeriNaziv(db, modelId, p.naziv, g.id);
    const slug = modelId === g.model_id ? g.slug : await slobodanSlug(db, modelId, g.slug, g.id);
    const { rows: [x] } = await db.query(
      `UPDATE generacije SET model_id = $2, naziv = $3, kod = $4, od_god = $5, do_god = $6, nazivi_izvora = $7,
         provjeriti = $8, slug = $9, rucno = true WHERE id = $1 RETURNING *`,
      [g.id, modelId, p.naziv, p.kod, p.od_god, p.do_god, p.nazivi_izvora, p.provjeriti, slug]);
    return x;
  }
  const mo = await jedan(db, 'SELECT id FROM modeli WHERE id = $1', [id(b.model_id)], 'Izaberite model.');
  const p = poljaGeneracije(b);
  await provjeriNaziv(db, mo.id, p.naziv);
  const slug = await slobodanSlug(db, mo.id, slugGeneracije(p.naziv, p.od_god, p.do_god));
  const { rows: [x] } = await db.query(
    `INSERT INTO generacije (model_id, naziv, kod, od_god, do_god, slug, nazivi_izvora, provjeriti, rucno)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING *`,
    [mo.id, p.naziv, p.kod, p.od_god, p.do_god, slug, p.nazivi_izvora, p.provjeriti]);
  return x;
}

const VRSTE = { marka, model, generacija };

export async function izmijeniVozilo(db, b = {}) {
  const fn = VRSTE[b.vrsta];
  if (!fn) throw greska('Nepoznata vrsta izmjene.');
  await db.query('LOCK TABLE marke, modeli, generacije IN SHARE ROW EXCLUSIVE MODE');
  return fn(db, b);
}

export async function listaMarki(db) {
  const { rows } = await db.query(`
    SELECT m.id, m.naziv, m.slug,
      (SELECT COUNT(*)::int FROM modeli mo WHERE mo.marka_id = m.id) modela,
      (SELECT COUNT(*)::int FROM generacije g JOIN modeli mo ON mo.id = g.model_id WHERE mo.marka_id = m.id AND NOT g.arhivirana) generacija,
      (SELECT COUNT(*)::int FROM dijelovi d WHERE d.marka_id = m.id AND d.status = 'aktivan') dijelova
    FROM marke m ORDER BY m.naziv`);
  return rows;
}

export async function modeliMarke(db, markaId) {
  const m = await jedan(db, 'SELECT id, naziv, slug FROM marke WHERE id = $1', [markaId], 'Marka ne postoji.');
  const { rows } = await db.query(`
    SELECT mo.id, mo.naziv, mo.slug, mo.rucno,
      COALESCE(json_agg(json_build_object('id', g.id, 'naziv', g.naziv, 'kod', g.kod, 'od_god', g.od_god, 'do_god', g.do_god,
        'slug', g.slug, 'nazivi_izvora', g.nazivi_izvora, 'provjeriti', g.provjeriti, 'rucno', g.rucno, 'iz_liste', g.kljuc_liste IS NOT NULL,
        'dijelova', (SELECT COUNT(*)::int FROM dijelovi d WHERE d.generacija_id = g.id AND d.status = 'aktivan'))
        ORDER BY g.od_god, g.naziv) FILTER (WHERE g.id IS NOT NULL), '[]') generacije
    FROM modeli mo LEFT JOIN generacije g ON g.model_id = mo.id AND NOT g.arhivirana
    WHERE mo.marka_id = $1 GROUP BY mo.id ORDER BY mo.naziv`, [m.id]);
  return { marka: m, modeli: rows };
}
