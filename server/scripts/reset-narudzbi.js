// Ručno iz server/ nakon objave. Ne pokretati iz deploya ili pri startu.
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pool, transakcija } from '../db/index.js';

try {
  if (process.argv[2] !== '--sve' || !process.env.DATABASE_URL) {
    console.error('Potrebni su --sve i podešena veza s bazom.');
    process.exitCode = 1;
  } else {
    const sql = await readFile(new URL('./reset-narudzbi.sql', import.meta.url), 'utf8');
    const broj = await transakcija(async db => {
      await db.query(sql);
      const { rows } = await db.query('SELECT count(*) AS broj FROM arhiva_narudzbi_10cb706.narudzbe');
      return rows[0].broj;
    });
    console.log('Arhivirano i uklonjeno narudžbi:', broj);
  }
} catch (e) {
  console.error(e.code === '42P06' ? 'Arhiva već postoji. Reset nije ponovljen.' : 'Reset nije potvrđen. Provjerite bazu.', e.code);
  process.exitCode = 1;
} finally {
  await pool.end();
}
