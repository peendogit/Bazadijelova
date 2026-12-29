import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { primijeniListuVozila, uskladiGeneracije, kljucListe } from '../lib/katalog-generacija.js';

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
  assert.deepEqual(broj,{aktivnih:2327,starih:0});
  const {rows} = await db.query('SELECT g.naziv FROM dijelovi d JOIN generacije g ON g.id=d.generacija_id');
  assert.deepEqual(rows,[{naziv:'Golf III'}]);
});

test('Razdvojene izvedbe iste generacije spajaju se, a dijelovi prelaze na spojenu', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.transaction(primijeniListuVozila);
  // izvedba kakva je bila u listi tipovi-1799, s dijelom, zahtjevom i pravilom otpada
  const kljuc = kljucListe({ marka:'Peugeot', model:'407', naziv:'407 (4-cil.)' });
  await db.query(`INSERT INTO generacije (model_id,naziv,kod,od_god,do_god,slug,kljuc_liste)
    SELECT model_id,'407 (4-cil.)','6D',2004,2008,'407-4-cil-2004-2008',$1 FROM generacije WHERE naziv='407'`, [kljuc]);
  await db.exec(`INSERT INTO otpadi(naziv,slug) VALUES ('Test','test');
    INSERT INTO dijelovi(otpad_id,naziv,generacija_id,auto_gen)
      SELECT 1,'Far',id,id FROM generacije WHERE naziv='407 (4-cil.)';
    INSERT INTO pravila_vozila(otpad_id,kljuc,generacija_id)
      SELECT 1,'407 1.6',id FROM generacije WHERE naziv='407 (4-cil.)';
    DELETE FROM verzije_vozila WHERE verzija='dopuna-2327';`);
  await db.transaction(primijeniListuVozila);
  const { rows:[d] } = await db.query(`SELECT g.naziv, g.arhivirana, d.auto_gen=g.id auto
    FROM dijelovi d JOIN generacije g ON g.id=d.generacija_id`);
  assert.deepEqual(d,{naziv:'407',arhivirana:false,auto:true});
  const { rows:[p] } = await db.query(`SELECT g.naziv FROM pravila_vozila p JOIN generacije g ON g.id=p.generacija_id`);
  assert.equal(p.naziv,'407');
  const { rows:[iz] } = await db.query(`SELECT arhivirana FROM generacije WHERE naziv='407 (4-cil.)'`);
  assert.equal(iz.arhivirana,true);
});

test('Generacija prebačena na drugu marku (DS3 pod DS → Citroën DS3) nosi svoje dijelove', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.transaction(primijeniListuVozila);
  // red kakav je bio pod markom DS prije prebacivanja
  const kljuc = kljucListe({ marka:'DS', model:'DS 3', naziv:'DS3 (Citroën)' });
  await db.query(`INSERT INTO generacije (model_id,naziv,od_god,do_god,slug,kljuc_liste)
    SELECT model_id,'DS3 (Citroën)',2009,2014,'ds3-citroen-2009-2014',$1 FROM generacije WHERE naziv='DS 3 Crossback'`, [kljuc]);
  await db.exec(`INSERT INTO otpadi(naziv,slug) VALUES ('Test','test');
    INSERT INTO dijelovi(otpad_id,naziv,generacija_id) SELECT 1,'Far',id FROM generacije WHERE naziv='DS3 (Citroën)';
    DELETE FROM verzije_vozila WHERE verzija='dopuna-2327';`);
  await db.transaction(primijeniListuVozila);
  const { rows:[d] } = await db.query(`SELECT m.naziv marka, g.naziv FROM dijelovi d JOIN generacije g ON g.id=d.generacija_id
    JOIN modeli mo ON mo.id=g.model_id JOIN marke m ON m.id=mo.marka_id`);
  assert.deepEqual(d,{marka:'Citroën',naziv:'DS3'});
  const { rows:[iz] } = await db.query(`SELECT arhivirana FROM generacije WHERE naziv='DS3 (Citroën)'`);
  assert.equal(iz.arhivirana,true);
});
