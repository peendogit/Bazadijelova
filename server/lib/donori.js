import { VIDLJIV } from './zivo.js';

// Jedan skupni upis po uvozu. Izvorni ID ostaje unutar otpada.
export async function uveziDonore(db, otpad, redovi) {
  const vozila = new Map();
  for (const r of redovi) {
    const id = String(r?.vozilo_id ?? r?.vehicleId ?? '').trim();
    if (!id || vozila.has(id)) continue;
    if (id.length > 128 || id === '[object Object]') throw Object.assign(new Error('Neispravan ID vozila.'), { status: 400 });
    const v = r.donor || {};
    const naziv = [v.make || r.marka, v.model || r.model].filter(Boolean).join(' ') || 'Vozilo';
    const opis = [v.year ?? r.godiste, v.engineCode ?? r.kod_motora, v.fuel ?? r.gorivo,
      v.power && v.power + ' kW', v.mileage && v.mileage + ' km', v.gearbox].filter(Boolean).join(' · ');
    const slike = [...new Set([v.image,...(Array.isArray(v.images) ? v.images : [])]
      .filter(s=>typeof s==='string' && /^https?:\/\//i.test(s)))];
    const broj = n => Number(n)>0 && Number.isFinite(Number(n)) ? Number(n) : null;
    const tekst = x => typeof x==='string' ? x.trim().slice(0,150) : null;
    const podaci = { naziv, opis, slika:slike[0] || null, slike,
      marka:tekst(v.make || r.marka), model:tekst(v.model || r.model), godina:broj(v.year || r.godiste),
      gorivo:tekst(v.fuel || r.gorivo), kod_motora:tekst(v.engineCode || r.kod_motora),
      snaga:broj(v.power || r.kw), km:broj(v.mileage || r.km), ccm:broj(v.displacement || r.ccm),
      mjenjac:tekst(v.gearbox || r.mjenjac), brzine:broj(v.gears || r.broj_brzina),
      kod_mjenjaca:tekst(v.gearboxCode || r.kod_mjenjaca), pogon:tekst(v.drive || r.pogon),
      karoserija:tekst(v.body || r.karoserija) };
    const dodano = Number.isSafeInteger(v.addedAt) && v.addedAt>0 ? v.addedAt : null;
    vozila.set(id, { id, podaci, dodano });
  }
  if (!vozila.size) return new Map();
  const podaci = JSON.stringify([...vozila.values()]);
  await db.query(`INSERT INTO donori(otpad_id,izvor_id,podaci,dodano)
    SELECT $1,x.id,x.podaci,x.dodano FROM jsonb_to_recordset($2::jsonb) AS x(id text,podaci jsonb,dodano bigint)
    LEFT JOIN donori stari ON stari.otpad_id=$1 AND stari.izvor_id=x.id
    WHERE stari.id IS NULL OR stari.podaci IS DISTINCT FROM x.podaci
      OR (x.dodano IS NOT NULL AND stari.dodano IS DISTINCT FROM x.dodano)
    ORDER BY length(x.id),x.id
    ON CONFLICT(otpad_id,izvor_id) DO UPDATE SET podaci=excluded.podaci,dodano=coalesce(excluded.dodano,donori.dodano)
`, [otpad,podaci]);
  const { rows } = await db.query('SELECT id,izvor_id FROM donori WHERE otpad_id=$1 AND izvor_id=ANY($2::text[])', [otpad,[...vozila.keys()]]);
  return new Map(rows.map(v => [v.izvor_id,v.id]));
}

// Jedan red po vozilu. Javni filteri ne grupišu milione dijelova.
export async function osvjeziKatalogDonora(db, otpad) {
  await db.query(`WITH izbor AS (
    SELECT donor_id,coalesce(min(generacija_id) FILTER (WHERE rucno_vozilo),
      CASE WHEN count(DISTINCT generacija_id)=1 THEN min(generacija_id) END) gen,
      bool_or(rucno_vozilo) rucno
    FROM dijelovi WHERE otpad_id=$1 AND donor_id IS NOT NULL AND status='aktivan' AND kolicina>0
    GROUP BY donor_id)
    UPDATE donori v SET katalog_gen=i.gen,rucno=i.rucno FROM izbor i
    WHERE v.otpad_id=$1 AND v.id=i.donor_id AND
      (v.katalog_gen IS DISTINCT FROM i.gen OR v.rucno IS DISTINCT FROM i.rucno)`,[otpad]);
}

const dostupno = `d.donor_id=v.id AND d.otpad_id=v.otpad_id AND d.status='aktivan' AND d.kolicina>0`;
const ponuda = () => `SELECT v.id,v.otpad_id,v.dodano,v.podaci,o.naziv otpad,o.grad,o.slug,
    ma.naziv marka,mo.naziv model,g.naziv generacija,g.od_god,g.do_god,
    concat_ws(' ',ma.naziv,g.naziv) naslov
    FROM donori v JOIN otpadi o ON o.id=v.otpad_id AND ${VIDLJIV()}
    JOIN generacije g ON g.id=v.katalog_gen AND NOT g.arhivirana
    JOIN modeli mo ON mo.id=g.model_id JOIN marke ma ON ma.id=mo.marka_id
    WHERE EXISTS (SELECT 1 FROM dijelovi d WHERE ${dostupno})`;

export async function opcijeDonora(db) {
  return (await db.query(`SELECT DISTINCT marka,model,generacija,od_god,do_god FROM (${ponuda()}) v ORDER BY marka,model,generacija`)).rows;
}

export async function ponudaVozila(db, id, prije, upit, marka='') {
  const { rows } = await db.query(`WITH kandidati AS (
      SELECT * FROM (${ponuda()}) v WHERE ($1::int IS NULL OR id=$1) AND ($4='' OR marka=$4)
    ),
    izbor AS (SELECT *,count(*) OVER ()::int ukupno FROM kandidati
      WHERE CASE
        WHEN $3::text='' THEN true
        -- Golf V nije prefiks za pretragu generacija Golf VI i Golf VII.
        WHEN EXISTS (SELECT 1 FROM kandidati k WHERE lower(k.generacija)=lower($3))
          THEN lower(generacija)=lower($3)
        WHEN EXISTS (SELECT 1 FROM kandidati k WHERE lower(k.model)=lower($3))
          THEN lower(model)=lower($3)
        ELSE strpos(lower(concat_ws(' ',naslov,marka,model,generacija,podaci->>'opis',otpad,grad)),lower($3))>0
      END),
    stranica AS MATERIALIZED (SELECT * FROM izbor WHERE ($2::int IS NULL OR (coalesce(dodano,0),id) <
        (coalesce((SELECT dodano FROM donori WHERE id=$2),0),$2))
      ORDER BY dodano DESC NULLS LAST,id DESC LIMIT 25)
    SELECT id,(CASE WHEN $1::int IS NULL THEN podaci-'slike' ELSE podaci END) || jsonb_build_object(
        'naziv',naslov,'marka',marka,'model',model,'generacija',generacija,'od_god',od_god,'do_god',do_god) podaci,otpad,grad,slug,ukupno,
      (SELECT count(*)::int FROM dijelovi d WHERE ${dostupno}) broj
    FROM stranica v ORDER BY dodano DESC NULLS LAST,id DESC`, [id,prije,upit,marka]);
  return rows;
}
