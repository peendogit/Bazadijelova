import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { primijeniListuVozila, uskladiGeneracije } from '../lib/katalog-generacija.js';

test('Nova lista čuva stare veze bez dodjele proizvoljne izvedbe', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  const stare = JSON.parse(readFileSync(new URL('../db/katalog-stare-generacije.json',import.meta.url),'utf8'));
  await db.transaction(tx=>uskladiGeneracije(tx,stare));
  await db.exec(`INSERT INTO otpadi(naziv,slug) VALUES ('Test','test');
    INSERT INTO dijelovi(otpad_id,naziv,generacija_id)
    SELECT 1,'Far',id FROM generacije WHERE naziv='Golf III'`);
  await db.transaction(primijeniListuVozila);
  await db.transaction(primijeniListuVozila);
  const { rows:[broj] } = await db.query(`SELECT count(*) FILTER (WHERE NOT arhivirana)::int aktivnih,
    count(*) FILTER (WHERE arhivirana)::int starih FROM generacije`);
  assert.deepEqual(broj,{aktivnih:1799,starih:67});
  const {rows} = await db.query('SELECT g.naziv FROM dijelovi d JOIN generacije g ON g.id=d.generacija_id');
  assert.deepEqual(rows,[{naziv:'Golf III'}]);
});
