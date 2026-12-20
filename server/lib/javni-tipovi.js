import { slugify } from './util.js';
import { VIDLJIV } from './zivo.js';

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

export async function izmijeniKatalog(db, { id, naziv, spoji, obrisi }) {
  await db.query('LOCK TABLE javni_tipovi IN SHARE ROW EXCLUSIVE MODE');
  const { rows } = await db.query('SELECT * FROM javni_tipovi');
  const stari = rows.find(t => t.id === id);
  const cilj = rows.find(t => t.id === spoji);
  if ((id != null && !stari) || (spoji != null && (!cilj || !stari || cilj === stari)))
    throw Object.assign(new Error('Provjerite odabrane tipove.'), { status: 400 });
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
