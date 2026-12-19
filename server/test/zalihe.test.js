// U server/ pokrenuti npm install --no-save @electric-sql/pglite@0.6.3 pa node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { promijeniStatus } from '../lib/prodaja.js';
import { uveziDijelove } from '../lib/uvoz.js';
import { povuciSve } from '../lib/izvor.js';

test('prodaja, uvoz i povrat', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await db.exec(schema);
  await db.exec("INSERT INTO otpadi(naziv,slug) VALUES('test','test')");
  const uvoz = (rows, potvrdjenoPrazno = false) => db.transaction(tx =>
    uveziDijelove(tx, 1, rows, { potpuno: true, izvor: 'program', potvrdjenoPrazno }));
  const status = (id, s) => db.transaction(tx => promijeniStatus(tx, id, 1, s));
  const dio = async () => (await db.query('SELECT * FROM dijelovi WHERE id=1')).rows[0];
  const a = { naziv: 'Far', sifra: '1', kolicina: 1, cijena: 55 };
  const b = { ...a, naziv: 'Vrata', sifra: '2' };
  await uvoz([a, b]);
  await db.exec(`INSERT INTO narudzbe(otpad_id,ime,telefon) VALUES(1,'test','0'),(1,'test','0');
    INSERT INTO narudzba_stavke(narudzba_id,dio_id,naziv,cijena_km)
    VALUES(1,1,'Far',55),(2,1,'Far',55)`);
  assert.equal((await dio()).status, 'aktivan');
  await status(1, 'potvrdjena');
  await assert.rejects(uvoz([a,a]), { status: 400 });
  await uvoz([a,b]);
  await uvoz([{ ...a, cijena: 60 },b]);
  await assert.rejects(status(2, 'potvrdjena'), { status: 409 });
  await status(2, 'otkazana');
  assert.equal((await dio()).status, 'prodan');
  await assert.rejects(uvoz([{ ...a, cijena: 70 }, { ...b, naziv: '' }]), { status: 400 });
  assert.equal(Number((await dio()).cijena_km), 60);
  assert.equal((await db.query('SELECT status FROM dijelovi WHERE id=2')).rows[0].status,'aktivan');
  await uvoz([b]);
  await status(1, 'otkazana');
  assert.equal((await dio()).status, 'prodan');
  await uvoz([a,b]);
  assert.equal((await dio()).status, 'aktivan');
  await db.exec("UPDATE narudzbe SET status='potvrdjena'");
  await db.exec(schema);
  await status(1, 'otkazana');
  assert.equal((await dio()).status, 'prodan');
  await status(2, 'otkazana');
  assert.equal((await dio()).status, 'aktivan');
  await uvoz([], true);
  assert.equal((await dio()).kolicina, 0);
  await db.exec('DELETE FROM dijelovi WHERE id=1');
  await assert.rejects(status(1, 'potvrdjena'), { status: 409 });
});

test('stranice i potvrda prazne zalihe', async () => {
  const lista = (...pages) => povuciSve('https://example.invalid', '', null,
    async () => ({ ok: true, json: async () => pages.shift() }));
  const item = { id: 10, available: true, images: [] };
  const kraj = { items: [], next: null };
  assert.equal((await lista({ items: [item], next: 10 }, kraj)).length, 1);
  await assert.rejects(lista({ items: [item], next: 10 }, { items: [], next: 10 }));
  await assert.rejects(lista({ items: [item] }));
  await assert.rejects(lista(kraj, { ok: true, inStock: 1 }));
  assert.deepEqual(await lista(kraj, { ok: true, inStock: 0 }), []);
  await assert.rejects(lista(...Array.from({ length: 400 }, (_, i) => ({ items: [], next: i + 1 }))), /400/);
});
