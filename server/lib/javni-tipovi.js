import { slugify } from './util.js';
import { VIDLJIV } from './zivo.js';
import { SINONIMI, SINONIMI_VERZIJA, UKLONI } from '../db/sinonimi-tipova.js';

// SQL izraz za poređenje naziva tipa bez obzira na velika slova, razmake i kvačice
export const normTip = (sql) =>
  `replace(replace(translate(lower(btrim(${sql})), 'čćšžČĆŠŽ', 'ccszccsz'), 'đ', 'dj'), 'Đ', 'dj')`;

// Samo za početni prenos. Dalje nazivima upravlja administrator.
const isti = new Map([
  ['interkuler', 'Intercooler'], ['vodena-pumpa', 'Pumpa vode'],
  ['uljna-pumpa', 'Pumpa ulja'], ['magljenka', 'Maglenka'],
  ['tapacirung-vrata', 'Tapacir vrata'], ['anlaser-alnaser', 'Elektropokretač'],
  ['motorni-racunar', 'Kompjuter motora (ECU)'], ['motorni-racunar-ecu', 'Kompjuter motora (ECU)'],
  ['kilometar-sat', 'Instrumenti (kilometar sat)'], ['klapna-gasa', 'Leptir gasa'],
  ['prednji-pojasevi', 'Prednji pojas'], ['zadnji-pojasevi', 'Zadnji pojas'],
  ['prednja-sajba', 'Šoferšajbna'], ['dizna', 'Brizgaljka'],
  ['poklopac-deklo-ventila', 'Poklopac ventila'], ['krovni-nosaci-galerija', 'Krovni nosači']
]);

export async function pokreniKatalog(db) {
  const pocetak = await db.query("INSERT INTO inicijalizacije VALUES ('javni-tipovi') ON CONFLICT DO NOTHING RETURNING naziv");
  if (!pocetak.rows.length) return;
  const { rows } = await db.query(`SELECT naziv FROM tipovi_dijelova ORDER BY id`);
  const uvoz = await db.query(`SELECT DISTINCT d.spec->>'tip_izvora' naziv
    FROM dijelovi d JOIN otpadi o ON o.id=d.otpad_id
    WHERE ${VIDLJIV()} AND d.status='aktivan' AND d.kolicina>0 AND d.spec->>'tip_izvora' IS NOT NULL ORDER BY naziv`);
  const katalog = new Map();
  for (const { naziv } of [...rows, ...uvoz.rows]) {
    const ime = isti.get(slugify(naziv)) || naziv.trim().replace(/\s+/g, ' ');
    const k = slugify(ime);
    if (!k) continue;
    if (!katalog.has(k)) katalog.set(k, new Set([ime]));
    katalog.get(k).add(naziv);
  }
  for (const [k, imena] of katalog) {
    const nazivi = [...imena];
    await db.query('INSERT INTO javni_tipovi (naziv, kljuc, nazivi) VALUES ($1,$2,$3)', [nazivi[0], k, nazivi]);
  }
}

// Dopuna zamjenskih naziva iz db/sinonimi-tipova.js, jednom po verziji liste.
// Ne pravi nove tipove i ne dira naziv koji već pripada drugom tipu.
// ukloni: nazivi koje treba skinuti s tipa (prvi u redu), nikad njegov glavni naziv.
export async function dodajSinonime(db, grupe = SINONIMI, verzija = SINONIMI_VERZIJA, ukloni = UKLONI) {
  const pocetak = await db.query('INSERT INTO inicijalizacije VALUES ($1) ON CONFLICT DO NOTHING RETURNING naziv',
    ['javni-tipovi-sinonimi-' + verzija]);
  if (!pocetak.rows.length) return null;
  await db.query('LOCK TABLE javni_tipovi IN SHARE ROW EXCLUSIVE MODE');
  const { rows } = await db.query('SELECT id, naziv, kljuc, nazivi FROM javni_tipovi ORDER BY id');
  const vlasnik = new Map();
  for (const t of rows) for (const n of t.nazivi) if (!vlasnik.has(slugify(n))) vlasnik.set(slugify(n), t);
  const izmijenjeni = new Set();
  let naziva = 0, uklonjeno = 0;
  for (const [glavni, ...ostali] of ukloni) {
    const tip = rows.find(t => t.kljuc === slugify(glavni)) || vlasnik.get(slugify(glavni));
    if (!tip) continue;
    const skini = new Set(ostali.map(slugify).filter(k => k !== slugify(tip.naziv)));
    const ostaje = tip.nazivi.filter(n => !skini.has(slugify(n)));
    if (ostaje.length === tip.nazivi.length) continue;
    for (const n of tip.nazivi) if (skini.has(slugify(n)) && vlasnik.get(slugify(n)) === tip) vlasnik.delete(slugify(n));
    uklonjeno += tip.nazivi.length - ostaje.length;
    tip.nazivi = ostaje;
    izmijenjeni.add(tip);
  }
  for (const [glavni, ...ostali] of grupe) {
    const tip = vlasnik.get(slugify(glavni));
    if (!tip) continue;
    for (const ime of ostali) {
      const k = slugify(ime);
      if (!k || vlasnik.has(k)) continue;
      tip.nazivi = [...tip.nazivi, ime];
      vlasnik.set(k, tip);
      izmijenjeni.add(tip);
      naziva++;
    }
  }
  for (const t of izmijenjeni) await db.query('UPDATE javni_tipovi SET nazivi=$1 WHERE id=$2', [t.nazivi, t.id]);
  return { tipova: izmijenjeni.size, naziva, uklonjeno };
}

export async function izmijeniKatalog(db, { id, naziv, spoji, obrisi, dodaj, ukloni }) {
  await db.query('LOCK TABLE javni_tipovi IN SHARE ROW EXCLUSIVE MODE');
  const { rows } = await db.query('SELECT * FROM javni_tipovi');
  const stari = rows.find(t => t.id === id);
  const cilj = rows.find(t => t.id === spoji);
  if ((id != null && !stari) || (spoji != null && (!cilj || !stari || cilj === stari)))
    throw Object.assign(new Error('Provjerite odabrane tipove.'), { status: 400 });
  if (stari && ukloni != null) {
    const k = slugify(ukloni);
    if (k === slugify(stari.naziv)) throw Object.assign(new Error('Glavni naziv se mijenja preko Uredi.'), { status: 400 });
    await db.query('UPDATE javni_tipovi SET nazivi=$1 WHERE id=$2', [stari.nazivi.filter(n => slugify(n) !== k), id]);
    return;
  }
  if (stari && dodaj != null) {
    const ime = String(dodaj).trim().replace(/\s+/g, ' ');
    const k = slugify(ime);
    if (!k || ime.length > 120) throw Object.assign(new Error('Unesite naziv do 120 znakova.'), { status: 400 });
    const postoji = rows.find(t => t.nazivi.some(n => slugify(n) === k));
    if (postoji === stari) return;
    if (postoji) throw Object.assign(new Error('Naziv već pripada tipu „' + postoji.naziv + '“.'), { status: 409 });
    await db.query('UPDATE javni_tipovi SET nazivi=$1 WHERE id=$2', [[...stari.nazivi, ime], id]);
    return;
  }
  if (obrisi || cilj) {
    if (cilj) await db.query('UPDATE javni_tipovi SET nazivi=$1 WHERE id=$2',
      [[...new Set([...cilj.nazivi, ...stari.nazivi])], cilj.id]);
    await db.query('DELETE FROM javni_tipovi WHERE id=$1', [id]);
    return;
  }
  const ime = String(naziv || '').trim().replace(/\s+/g, ' ');
  const k = slugify(ime);
  if (!k || ime.length > 120) throw Object.assign(new Error('Unesite naziv do 120 znakova.'), { status: 400 });
  const postoji = rows.find(t => t !== stari && t.nazivi.some(n => slugify(n) === k));
  if (postoji) throw Object.assign(new Error('Naziv već pripada tipu „' + postoji.naziv + '“.'), { status: 409 });
  if (stari) await db.query('UPDATE javni_tipovi SET naziv=$1, kljuc=$2, nazivi=$3 WHERE id=$4',
    [ime, k, [...new Set([ime, ...stari.nazivi])], id]);
  else await db.query('INSERT INTO javni_tipovi (naziv, kljuc, nazivi) VALUES ($1,$2,$3)', [ime, k, [ime]]);
}
