import fs from 'node:fs';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import pg from 'pg';

let db;
let spremno = false;
try {
  const tekst = fs.readFileSync('.env', 'utf8');
  const env = dotenv.parse(tekst);
  const email = env.ADMIN_EMAIL?.trim();
  if (!email || !env.DATABASE_URL || !env.JWT_SECRET?.trim() || email.toLowerCase().endsWith('@demo.ba')) {
    throw new Error();
  }
  const nova = fs.readFileSync(0, 'utf8');
  if ([...nova.trim()].length < 12 || Buffer.byteLength(nova) > 72 || /[\r\n\0]/.test(nova)) {
    console.error('Potrebno je najmanje 12 znakova i najviše 72 UTF-8 bajta.');
    process.exit(1);
  }
  const hash = await bcrypt.hash(nova, 12);
  const izmjena = tekst.replace(/^[ \t]*(?:export[ \t]+)?(?:ADMIN_LOZINKA|DEMO_PRIJAVA)[ \t]*=.*$/gm, '')
    .trimEnd() + '\nDEMO_PRIJAVA=0\n';
  const provjera = dotenv.parse(izmjena);
  if (provjera.ADMIN_LOZINKA !== undefined || provjera.DEMO_PRIJAVA !== '0' ||
      Object.keys(env).some(k => !['ADMIN_LOZINKA','DEMO_PRIJAVA'].includes(k) && env[k] !== provjera[k])) throw new Error();
  db = new pg.Client({ connectionString: env.DATABASE_URL });
  await db.connect();
  await db.query('BEGIN');
  const { rows } = await db.query(`SELECT id, lozinka_hash FROM korisnici
    WHERE lower(email)=lower($1) AND uloga='admin' FOR UPDATE`, [email]);
  if (rows.length !== 1) throw new Error();
  if (await bcrypt.compare(nova, rows[0].lozinka_hash)) {
    console.error('Izaberite novu lozinku.');
    throw new Error();
  }
  const id = rows[0].id;
  await db.query('UPDATE korisnici SET lozinka_hash=$1 WHERE id=$2', [hash, id]);
  await db.query('DELETE FROM sesije WHERE korisnik_id=$1', [id]);
  await db.query("INSERT INTO admin_dnevnik (admin_id, radnja, status) VALUES ($1, 'Promjena administratorske lozinke', 200)", [id]);
  fs.writeFileSync('.env.admin-tmp', izmjena, { flag: 'wx', mode: 0o600 });
  spremno = true;
  await db.query('COMMIT');
  console.log('Lozinka je promijenjena i prethodne sesije su odjavljene.');
  fs.renameSync('.env.admin-tmp', '.env');
  spremno = false;
  console.log('Postavke su sačuvane. Demo prijava je isključena.');
} catch {
  if (db) await db.query('ROLLBACK').catch(() => {});
  if (spremno) fs.rmSync('.env.admin-tmp', { force: true });
  console.error('Postupak nije dovršen. Provjerite verziju aplikacije, administratorski nalog i postavke servera.');
  process.exitCode = 1;
} finally {
  if (db) await db.end().catch(() => {});
}
