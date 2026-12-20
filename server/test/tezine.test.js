import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pool } from '../db/index.js';
import { TIPOVI } from '../db/katalog-podaci.js';
import admin from '../routes/admin.js';

test('Admin prikazuje sve težine, uključujući tipove bez artikala', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  for (const [naziv, , kg] of TIPOVI)
    await db.query('INSERT INTO tipovi_dijelova(naziv, tezina_kg) VALUES ($1,$2)', [naziv, kg]);
  await db.exec(`INSERT INTO otpadi(naziv,slug) VALUES ('Test','test');
    INSERT INTO dijelovi(otpad_id,naziv,tip_id,status) VALUES
    (1,'A',1,'aktivan'),(1,'B',1,'prodan'),(1,'C',NULL,'aktivan');`);
  t.mock.method(pool, 'query', (sql, p) => db.query(sql, p));
  const ruta = admin.stack.find(s => s.route?.path === '/tipovi' && s.route.methods.get);
  const odgovor = await new Promise((resolve, reject) =>
    ruta.route.stack.at(-1).handle({}, { json: resolve }, reject));
  assert.equal(odgovor.tipovi.length, TIPOVI.length);
  assert.equal(odgovor.bez_tipa, 1);
  assert.equal(odgovor.tipovi.find(t => t.id === 1).dijelova, 1);
  assert.equal(odgovor.tipovi.find(t => t.id === 2).dijelova, 0);
});
