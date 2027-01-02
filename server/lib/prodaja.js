// Pozivati unutar transakcije. Redoslijed zaključavanja je isti za sve narudžbe.
export async function promijeniStatus(db, id, otpad, status) {
  const { rows: [staro] } = await db.query(
    `SELECT status FROM narudzbe WHERE id = $1 AND otpad_id = $2 FOR UPDATE`, [id, otpad]);
  if (!staro) return null;
  const { rows: [n] } = await db.query(
    `UPDATE narudzbe SET status = $3 WHERE id = $1 AND otpad_id = $2 RETURNING *`,
    [id, otpad, status]);
  const prodaja = (s) => ['potvrdjena', 'poslana', 'zavrsena'].includes(s);
  if (prodaja(staro.status) !== prodaja(status)) {
    const { rows: dijelovi } = await db.query(
      `SELECT d.id, d.status, d.kolicina FROM narudzba_stavke s
       JOIN dijelovi d ON d.id = s.dio_id
       WHERE s.narudzba_id = $1 AND d.otpad_id = $2 ORDER BY d.id FOR UPDATE OF d`,
      [n.id, otpad]);
    const { rows: [stavke] } = await db.query(
      'SELECT COUNT(*) FILTER (WHERE NOT rucna_ponuda)::int AS broj, COUNT(*)::int ukupno FROM narudzba_stavke WHERE narudzba_id = $1', [n.id]);
    if (prodaja(status) && (!stavke.ukupno || dijelovi.length !== stavke.broj || dijelovi.some(d => d.status !== 'aktivan' || d.kolicina <= 0))) {
      throw Object.assign(new Error('Dio više nije dostupan za prodaju.'), { status: 409 });
    }
    // Poslije otkazivanja i druga ranije potvrđena narudžba može držati dio prodanim.
    await db.query(
      `WITH stanje AS (
         SELECT d.id, EXISTS (
           SELECT 1 FROM narudzba_stavke s JOIN narudzbe n ON n.id = s.narudzba_id
           WHERE s.dio_id = d.id AND n.otpad_id = $2 AND n.status IN ('potvrdjena','poslana','zavrsena')
         ) AS prodan
         FROM dijelovi d WHERE d.id = ANY($1::int[]) AND d.otpad_id = $2
       )
       UPDATE dijelovi d SET prodan_na_sajtu = stanje.prodan,
         status = CASE WHEN stanje.prodan OR d.kolicina <= 0 THEN 'prodan' ELSE 'aktivan' END,
         azuriran = NOW()
       FROM stanje WHERE d.id = stanje.id`,
      [dijelovi.map(d => d.id), otpad]);
  }
  return n;
}
