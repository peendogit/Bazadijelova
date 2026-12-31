import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pokreniKatalog, izmijeniKatalog } from '../lib/javni-tipovi.js';
import { pool } from '../db/index.js';
import express from 'express';
import javno from '../routes/javno.js';

test('Katalog čuva artikle, strane i stare nazive, bez ponovnog dodavanja', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await db.exec(`
    INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES ('Test','test',true,NOW());
    INSERT INTO tipovi_dijelova(naziv,tezina_kg) VALUES ('Pumpa vode',2),('Žmigavac',1);
    INSERT INTO dijelovi(otpad_id,naziv,spec) VALUES
      (1,'Dio A','{"tip_izvora":"Vodena pumpa","strana_dijela":"Lijeva"}'),
      (1,'Dio B','{"tip_izvora":"Zmigavac"}');`);
  const izmijeni = podaci => db.transaction(tx => izmijeniKatalog(tx, podaci));
  const lista = async () => (await db.query('SELECT * FROM javni_tipovi ORDER BY id')).rows;
  await db.transaction(pokreniKatalog);
  assert.equal((await lista()).length, 2);
  await assert.rejects(izmijeni({ naziv: '  ZMIGAVAC ' }), { status: 409 });
  await izmijeni({ naziv: 'Novi tip' });
  await izmijeni({ id: 3, naziv: 'Rashladna pumpa' });
  await izmijeni({ id: 1, spoji: 3 });
  await izmijeni({ id: 2, obrisi: true });
  await db.transaction(pokreniKatalog);
  assert.equal((await lista()).length, 1);
  assert.equal((await db.query('SELECT id FROM dijelovi')).rows.length, 2);
  t.mock.method(pool, 'query', (sql, p) => db.query(sql, p));
  const app = express().use(javno).listen(0, '127.0.0.1');
  t.after(() => app.close());
  await new Promise(resolve => app.once('listening', resolve));
  const get = async path => (await fetch('http://127.0.0.1:' + app.address().port + path)).json();
  const filteri = await get('/filteri');
  assert.deepEqual(filteri.tipovi, ['Rashladna pumpa']);
  assert.deepEqual(filteri.strane, [{ tip: 'Rashladna pumpa', strana: 'Lijeva' }]);
  assert.equal((await get('/dijelovi?q=Rashladna%20pumpa')).ukupno, 1);

  assert.equal((await get('/dijelovi?q=Rashladna%20pumpa&tip=3')).ukupno, 1);
  await izmijeni({ naziv: 'Far' });
  await db.exec(`INSERT INTO dijelovi(otpad_id,naziv,spec) VALUES
    (1,'Far lijevi','{"tip_izvora":"FAR","strana_dijela":"Lijeva"}'),
    (1,'Poklopac fara','{"tip_izvora":"Poklopac fara"}'),
    (1,'Far xenon','{"tip_izvora":"Far xenon"}'),
    (1,'Far','{}'),(1,'Nosač fara','{}');`);
  const far = (await lista()).find(t => t.naziv === 'Far');
  const upit = '/dijelovi?q=Far&tip=' + far.id;
  assert.deepEqual((await get(upit)).dijelovi.map(d => d.naziv).sort(), ['Far','Far lijevi']);
  assert.equal((await get(upit + '&strana_dijela=Lijeva')).ukupno, 1);
  assert.equal((await get('/dijelovi?q=Far')).ukupno, 5);
  assert.equal((await get('/dijelovi?q=Far&tip=999')).ukupno, 0);

  await db.exec(`INSERT INTO dijelovi(otpad_id,naziv,kreiran)
    SELECT 1, 'Dio ' || n, NOW() FROM generate_series(1,30) n;
    ALTER TABLE dijelovi ADD COLUMN IF NOT EXISTS izdvojen_do TIMESTAMPTZ;
    UPDATE dijelovi SET izdvojen_do = NOW() + interval '1 hour' WHERE id=1;
    UPDATE dijelovi SET izdvojen_do = NOW() - interval '1 hour' WHERE id=2;`);
  const pregled = await get('/dijelovi?pregled=1');
  const prva = await get('/dijelovi');
  const druga = await get('/dijelovi?strana=2');
  const prazna = await get('/dijelovi?strana=3');
  assert.equal(pregled.dijelovi.length, 8);
  assert.deepEqual(pregled.dijelovi, prva.dijelovi.slice(0,8));
  assert.equal(prva.dijelovi[0].id, 37);
  assert.equal(prva.ukupno, 37);
  assert.equal(druga.ukupno, 37);
  assert.equal(druga.dijelovi.length, 13);
  assert.equal(new Set([...prva.dijelovi, ...druga.dijelovi].map(d => d.id)).size, 37);
  assert.equal(prazna.ukupno, 37);
  assert.equal(prazna.dijelovi.length, 0);

  await db.exec(`INSERT INTO marke(naziv,slug) VALUES ('Volkswagen','vw');
    INSERT INTO modeli(marka_id,naziv,slug) VALUES (1,'Golf','golf');
    INSERT INTO generacije(model_id,naziv,kod,slug) VALUES (1,'Golf VI','5K','g6');
    INSERT INTO dijelovi(otpad_id,naziv,marka_id,generacija_id,model_izvora,rucno_vozilo,spec) VALUES
      (1,'Prednje',1,1,'Astra',true,'{"drugi_oem":"AB-123"}'),
      (1,'Senzor',NULL,NULL,'Astra',false,'{"marka_izvora":"Opel","interna_sifra":"T1234"}');
    INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES ('Skriven','skriven',false,now());
    INSERT INTO dijelovi(otpad_id,naziv,generacija_id) VALUES (2,'Senzor',1);`);
  assert.equal((await get('/dijelovi')).ukupno, 39);
  for (const upit of ['model=VW%20Golf','model=5K','generacija=1','q=Golf','oznaka=AB123']) {
    assert.deepEqual((await get('/dijelovi?' + upit)).dijelovi.map(d => d.naziv), ['Prednje'], upit);
  }
  for (const upit of ['model=Astra','model=Opel','q=Astra','oznaka=t1234']) {
    assert.deepEqual((await get('/dijelovi?' + upit)).dijelovi.map(d => d.naziv), ['Senzor'], upit);
  }
  assert.equal((await get('/dijelovi?model=%25')).ukupno, 0);
  await db.exec("UPDATE modeli SET naziv='Testmodel' WHERE id=1");
  assert.equal((await get('/dijelovi?model=Testmodel')).ukupno, 1);
  await db.exec(`INSERT INTO dijelovi(otpad_id,generacija_id,naziv,spec) VALUES
    (1,1,'Far lijevi','{"tip_izvora":"FAR"}'),(1,1,'Zadnji branik','{}'),
    (1,1,'Brava vrata','{}'),(1,1,'Alternator','{}'),(1,1,'Crijevo serva','{}');`);
  assert.deepEqual(await get('/marke?lista=1'), [{id:1,naziv:'Volkswagen',slug:'vw'}]);
  assert.equal((await get('/marke'))[0].broj, 1);
  const model=await get('/generacije/1');
  assert.equal(model.kategorije.length,23);
  assert.equal(model.ukupno,6);
  for(const slug of ['naprijed','nazad','vrata','motor','prednji','ostalo']) {
    const grupa=model.kategorije.find(x=>x.id===slug);
    assert.equal(grupa.broj,1,slug);
    const rez=await get('/dijelovi?generacija=1&kategorija='+grupa.slug);
    assert.equal(rez.ukupno,grupa.broj,slug);
  }
});
