// Jednokratno, samo za javne zahtjeve „Tražim dio“ i odgovore na njih.
import 'dotenv/config';
import { pool, transakcija } from '../db/index.js';
import { resetZahtjeva } from "../lib/reset-zahtjeva.js";


if (process.argv[2] === '--sve' && process.env.DATABASE_URL) {
  try {
    console.log('Arhivirano i uklonjeno zahtjeva:', await transakcija(resetZahtjeva));
  } catch (e) {
    console.error(e.code === '42P06' ? 'Arhiva već postoji. Reset nije ponovljen.' : 'Reset nije potvrđen.', e.code);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
} else {
  console.error('Potrebni su --sve i podešena veza s bazom.');
  process.exitCode = 1;
}
