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
    const slika = /^https?:\/\//i.test(v.image) ? v.image : null;
    vozila.set(id, { id, podaci: { naziv, opis, slika } });
  }
  if (!vozila.size) return new Map();
  const podaci = JSON.stringify([...vozila.values()]);
  await db.query(`INSERT INTO donori(otpad_id,izvor_id,podaci)
    SELECT $1,x.id,x.podaci FROM jsonb_to_recordset($2::jsonb) AS x(id text,podaci jsonb) ORDER BY x.id
    ON CONFLICT(otpad_id,izvor_id) DO UPDATE SET podaci=excluded.podaci
    WHERE donori.podaci IS DISTINCT FROM excluded.podaci`, [otpad,podaci]);
  const { rows } = await db.query('SELECT id,izvor_id FROM donori WHERE otpad_id=$1 AND izvor_id=ANY($2::text[])', [otpad,[...vozila.keys()]]);
  return new Map(rows.map(v => [v.izvor_id,v.id]));
}

export async function ponudaVozila(db, id, prije, upit) {
  const { rows } = await db.query(`SELECT v.id,v.podaci,o.naziv otpad,o.grad,o.slug,b.broj
    FROM donori v JOIN otpadi o ON o.id=v.otpad_id AND ${VIDLJIV()}
    CROSS JOIN LATERAL (SELECT count(*)::int broj FROM dijelovi d
      WHERE d.donor_id=v.id AND d.otpad_id=v.otpad_id AND d.status='aktivan' AND d.kolicina>0) b
    WHERE b.broj>0 AND ($1::int IS NULL OR v.id=$1) AND ($2::int IS NULL OR v.id<$2)
      AND strpos(lower(concat_ws(' ',v.podaci->>'naziv',v.podaci->>'opis',o.naziv,o.grad)),lower($3::text))>0
    ORDER BY v.id DESC LIMIT 25`, [id,prije,upit]);
  return rows;
}
