import { osvjeziKatalogDonora } from './donori.js';
import { createHash } from 'node:crypto';

export async function zakljucaj(db, otpad) {
  await db.query('SELECT id FROM otpadi WHERE id=$1 FOR UPDATE', [otpad]);
}

export async function pravila(db, otpad) {
  const { rows } = await db.query('SELECT kljuc,generacija_id FROM pravila_vozila WHERE otpad_id=$1',[otpad]);
  return new Map(rows.map(r => [r.kljuc,r.generacija_id]));
}

const katalog = `SELECT g.id,m.naziv marka,mo.naziv model,g.naziv,g.od_god,g.do_god,mo.marka_id
  FROM generacije g JOIN modeli mo ON mo.id=g.model_id JOIN marke m ON m.id=mo.marka_id
  WHERE NOT g.arhivirana ORDER BY m.naziv,mo.naziv,g.od_god,g.id`;

export async function pregled(db, otpad, izvor) {
  const pojedinacno = !!izvor;
  const { rows } = await db.query(`SELECT ${pojedinacno ? "('v:' || d.donor_id)" : 'd.izvor_vozila'} kljuc,
    count(*)::int dijelova,count(*) FILTER (WHERE d.generacija_id IS NULL)::int neupareno,count(DISTINCT d.donor_id)::int vozila,
    array_agg(DISTINCT d.generacija_id) trenutno,array_agg(DISTINCT d.auto_gen) prijedlog,
    min(CASE WHEN d.auto_gen IS NULL THEN 0 WHEN d.sigurnost='visoka' THEN 2 ELSE 1 END) nivo
    ${pojedinacno ? ",v.izvor_id,v.podaci-'slike' AS podaci" : ''}
    FROM dijelovi d ${pojedinacno ? 'JOIN donori v ON v.id=d.donor_id AND v.otpad_id=d.otpad_id' : ''}
    WHERE d.otpad_id=$1 AND d.izvor_vozila IS NOT NULL
    ${pojedinacno ? 'AND d.izvor_vozila=$2 GROUP BY d.donor_id,v.id' : 'GROUP BY d.izvor_vozila'}
    ORDER BY nivo,dijelova DESC,kljuc`, pojedinacno ? [otpad,izvor] : [otpad]);
  const mapa = await pravila(db,otpad);
  const stavke = rows.map(r => ({...r, pravilo:mapa.get(r.kljuc), nivo:r.prijedlog.length>1 ? Math.min(1,r.nivo) : r.nivo}));
  if (pojedinacno) return { stavke };
  const istorija = (await db.query(`SELECT coalesce(v.izvor_id,i.kljuc) kljuc,i.vrijeme,i.prije,i.poslije,i.dijelova,k.ime,k.uloga
    FROM istorija_vozila i LEFT JOIN donori v ON v.otpad_id=i.otpad_id AND i.kljuc='v:'||v.id
    LEFT JOIN korisnici k ON k.id=i.autor WHERE i.otpad_id=$1 ORDER BY i.id DESC LIMIT 50`,[otpad])).rows;
  return { stavke, istorija, katalog:(await db.query(katalog)).rows };
}

function odbij(poruka, status=400) {
  throw Object.assign(new Error(poruka), { status });
}

export async function izmjena(db, otpad, autor, { kljuc, generacija, potvrda, potvrdiPrijedlog }) {
  if (typeof kljuc !== 'string' || !kljuc || kljuc.length>2000) odbij('Izaberite izvor.');
  await zakljucaj(db,otpad);
  const donor = /^v:\d+$/.test(kljuc);
  if (!donor && !kljuc.startsWith('m:')) odbij('Za vozilo bez naziva koristite pojedinačnu ispravku.');
  const mapa = await pravila(db,otpad);
  const stara = mapa.get(kljuc);
  const katalogRedovi = (await db.query(katalog)).rows;
  const cilj = katalogRedovi.find(g=>g.id===generacija);
  if (!cilj && (generacija !== null || !stara)) odbij('Izaberite generaciju.');
  const uslov = donor ? "d.donor_id=$2" : `d.izvor_vozila=$2 AND NOT EXISTS
    (SELECT 1 FROM pravila_vozila p WHERE p.otpad_id=d.otpad_id AND p.kljuc='v:'||d.donor_id)`;
  const p = [otpad,donor ? Number(kljuc.slice(2)) : kljuc];
  const { rows } = await db.query(`SELECT d.id,d.rucno_vozilo,d.donor_id,d.generacija_id,d.izvor_vozila,d.auto_gen,d.auto_marka
    FROM dijelovi d WHERE d.otpad_id=$1 AND ${uslov} ORDER BY d.id FOR UPDATE`,p);
  if (!rows.length && !stara) odbij('Nema dijelova za primjenu.');
  const naziv = g => g ? [g.marka,g.model,g.naziv,g.od_god].join(' ') : 'Bez ručnog pravila';
  const rezultat = { prije:naziv(katalogRedovi.find(g=>g.id===stara)), poslije:naziv(cilj),
    dijelova:rows.length, vozila:new Set(rows.map(r=>r.donor_id).filter(Boolean)).size };
  if (potvrdiPrijedlog !== undefined) {
    if (!cilj || stara || donor || !Number.isInteger(potvrdiPrijedlog) || potvrdiPrijedlog < 1
        || rows.filter(r=>r.generacija_id === null).length !== potvrdiPrijedlog
        || rows.some(r=>r.rucno_vozilo || r.auto_gen !== generacija
          || (r.generacija_id !== null && r.generacija_id !== generacija)
          || (r.auto_marka !== null && r.auto_marka !== cilj.marka_id))) {
      odbij('Prijedlog se promijenio ili nije jednoznačan. Osvježite pregled.',409);
    }
  } else {
    const otisak = createHash('sha256').update(JSON.stringify([otpad,autor,kljuc,generacija,stara,rezultat,
      rows.map(r=>[r,mapa.get(r.izvor_vozila)])])).digest('hex');
    if (potvrda === undefined) return {...rezultat, potvrda:otisak};
    if (potvrda !== otisak) odbij('Podaci su promijenjeni. Ponovite pregled.',409);
  }
  if (cilj) await db.query(`INSERT INTO pravila_vozila VALUES ($1,$2,$3)
    ON CONFLICT(otpad_id,kljuc) DO UPDATE SET generacija_id=excluded.generacija_id`,[otpad,kljuc,generacija]);
  else await db.query('DELETE FROM pravila_vozila WHERE otpad_id=$1 AND kljuc=$2',[otpad,kljuc]);
  // Uklanjanje izuzetka vraća pravilo modela, pa tek onda automatski izbor.
  await db.query(`WITH izbor AS (
    SELECT d.id,coalesce(v.generacija_id,m.generacija_id) gen FROM dijelovi d
    LEFT JOIN pravila_vozila v ON v.otpad_id=d.otpad_id AND v.kljuc='v:'||d.donor_id
    LEFT JOIN pravila_vozila m ON m.otpad_id=d.otpad_id AND m.kljuc=d.izvor_vozila
    WHERE d.otpad_id=$1 AND ${uslov})
    UPDATE dijelovi d SET generacija_id=coalesce(i.gen,CASE WHEN d.sigurnost='visoka' THEN d.auto_gen END),
      marka_id=coalesce(mo.marka_id,d.auto_marka), rucno_vozilo=i.gen IS NOT NULL,
      uvoz_otisak=NULL,azuriran=now()
    FROM izbor i LEFT JOIN generacije g ON g.id=i.gen LEFT JOIN modeli mo ON mo.id=g.model_id
    WHERE d.id=i.id`,p);
  await db.query(`INSERT INTO istorija_vozila(otpad_id,kljuc,autor,prije,poslije,dijelova)
    VALUES($1,$2,$3,$4,$5,$6)`,[otpad,kljuc,autor,rezultat.prije,rezultat.poslije,rows.length]);
  await osvjeziKatalogDonora(db,otpad);
  return { ok:true };
}
