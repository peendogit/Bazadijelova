export async function resetZahtjeva(db) {
  // Postojeća arhiva zaustavlja ponovno brisanje.
  await db.query("SET LOCAL lock_timeout = '5s'");
  await db.query('CREATE SCHEMA arhiva_zahtjeva_e4f4e61');
  await db.query('REVOKE ALL ON SCHEMA arhiva_zahtjeva_e4f4e61 FROM PUBLIC');
  await db.query('LOCK TABLE zahtjevi, ponude IN SHARE ROW EXCLUSIVE MODE');
  await db.query('CREATE TABLE arhiva_zahtjeva_e4f4e61.zahtjevi AS TABLE zahtjevi');
  await db.query('CREATE TABLE arhiva_zahtjeva_e4f4e61.ponude AS TABLE ponude');
  await db.query('DELETE FROM zahtjevi');
  const { rows: [r] } = await db.query(`
    SELECT EXISTS (SELECT FROM zahtjevi) OR EXISTS (SELECT FROM ponude) AS preostalo,
      (SELECT count(*) FROM arhiva_zahtjeva_e4f4e61.zahtjevi) AS broj`);
  if (r.preostalo) throw new Error('Nepotpun reset');
  return r.broj;
}
