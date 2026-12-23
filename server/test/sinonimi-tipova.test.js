import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import express from 'express';
import { pokreniKatalog, dodajSinonime, izmijeniKatalog } from '../lib/javni-tipovi.js';
import { SINONIMI, UKLONI } from '../db/sinonimi-tipova.js';
import { slugify } from '../lib/util.js';
import { pool } from '../db/index.js';
import javno from '../routes/javno.js';

test('Lista zamjenskih naziva nema isti naziv u dva tipa', () => {
  const vlasnik = new Map();
  for (const [glavni, ...ostali] of SINONIMI) {
    for (const ime of [glavni, ...ostali]) {
      const k = slugify(ime);
      assert.ok(k, 'prazan naziv u grupi ' + glavni);
      const v = vlasnik.get(k);
      assert.ok(!v || slugify(v) === slugify(glavni), `„${ime}“ je i kod „${v}“ i kod „${glavni}“`);
      vlasnik.set(k, glavni);
    }
  }
});

test('Zamjenski nazivi se dodaju jednom, ne diraju druge tipove i nalaze dijelove', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await db.exec(`
    INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES ('Test','test',true,NOW());
    INSERT INTO tipovi_dijelova(naziv,tezina_kg) VALUES ('Elektropokretač',5),('Prednji branik',10),('Hauba',20),('Poklopac motora',5);`);
  await db.transaction(pokreniKatalog);
  // Dijelovi stižu poslije prvog prenosa kataloga, kao od novog otpada
  await db.exec(`INSERT INTO dijelovi(otpad_id,naziv,spec) VALUES
      (1,'Anlaser Golf 5','{"tip_izvora":"ANLASER"}'),
      (1,'Elektropokretač Passat','{"tip_izvora":"Elektropokretač"}'),
      (1,'Starter','{}'),
      (1,'Branik prednji Astra','{"tip_izvora":"Odbojnik prednji"}'),
      (1,'Prednji branik Golf','{"tip_izvora":"Prednji branik"}'),
      (1,'Poklopac motora','{"tip_izvora":"Poklopac motora"}');`);
  const grupe = [
    ['Elektropokretač', 'Anlaser', 'Starter', 'Elektro pokretač'],
    ['Prednji branik', 'Odbojnik prednji', 'Branik prednji'],
    ['Hauba', 'Poklopac motora', 'Kapa motora'],
    ['Nepostojeći tip', 'Nešto'],
  ];
  const rez = await db.transaction(tx => dodajSinonime(tx, grupe, 'test', []));
  assert.deepEqual(rez, { tipova: 3, naziva: 6, uklonjeno: 0 });
  assert.equal(await db.transaction(tx => dodajSinonime(tx, grupe, 'test', [])), null);
  const tipovi = Object.fromEntries((await db.query('SELECT naziv, nazivi FROM javni_tipovi')).rows.map(r => [r.naziv, r.nazivi]));
  assert.deepEqual(tipovi['Elektropokretač'], ['Elektropokretač', 'Anlaser', 'Starter', 'Elektro pokretač']);
  assert.deepEqual(tipovi['Hauba'], ['Hauba', 'Kapa motora']);
  assert.deepEqual(tipovi['Poklopac motora'], ['Poklopac motora']);
  assert.equal(Object.keys(tipovi).length, 4);

  t.mock.method(pool, 'query', (sql, p) => db.query(sql, p));
  const app = express().use(javno).listen(0, '127.0.0.1');
  t.after(() => app.close());
  await new Promise(resolve => app.once('listening', resolve));
  const get = async path => (await fetch('http://127.0.0.1:' + app.address().port + path)).json();
  const id = naziv => db.query('SELECT id FROM javni_tipovi WHERE naziv=$1', [naziv]).then(r => r.rows[0].id);
  const nazivi = r => r.dijelovi.map(d => d.naziv).sort();

  // Izbor tipa s liste: svi zamjenski nazivi, bez obzira na velika slova i kvačice
  assert.deepEqual(nazivi(await get('/dijelovi?q=Elektropokretac&tip=' + await id('Elektropokretač'))),
    ['Anlaser Golf 5', 'Elektropokretač Passat', 'Starter']);
  assert.deepEqual(nazivi(await get('/dijelovi?tip=' + await id('Prednji branik'))), ['Branik prednji Astra', 'Prednji branik Golf']);
  // Slobodan unos zamjenskog naziva nađe cijeli tip
  assert.deepEqual(nazivi(await get('/dijelovi?q=starter')), ['Anlaser Golf 5', 'Elektropokretač Passat', 'Starter']);
  assert.deepEqual(nazivi(await get('/dijelovi?q=odbojnik%20prednji')), ['Branik prednji Astra', 'Prednji branik Golf']);
  // Naziv drugog tipa ostaje odvojen
  assert.deepEqual(nazivi(await get('/dijelovi?tip=' + await id('Hauba'))), []);

  // Admin dodaje i uklanja pojedinačni naziv
  const izmijeni = podaci => db.transaction(tx => izmijeniKatalog(tx, podaci));
  const hauba = await id('Hauba');
  await izmijeni({ id: hauba, dodaj: 'Haube' });
  await assert.rejects(izmijeni({ id: hauba, dodaj: 'poklopac MOTORA' }), { status: 409 });
  await assert.rejects(izmijeni({ id: hauba, ukloni: 'hauba' }), { status: 400 });
  await izmijeni({ id: hauba, ukloni: 'kapa motora' });
  assert.deepEqual((await db.query('SELECT nazivi FROM javni_tipovi WHERE id=$1', [hauba])).rows[0].nazivi, ['Hauba', 'Haube']);
});

test('Prava lista se primjenjuje bez greške', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const glavni = [...new Set(SINONIMI.map(g => g[0]))];
  await db.query('INSERT INTO javni_tipovi (naziv, kljuc, nazivi) SELECT n, k, ARRAY[n] FROM unnest($1::text[], $2::text[]) AS x(n, k)',
    [glavni, glavni.map(slugify)]);
  const rez = await db.transaction(tx => dodajSinonime(tx));
  assert.equal(rez.tipova, glavni.length);
  assert.ok(rez.naziva > 1000);
});

test('Opšti tip bez strane gubi zamjenske nazive, prednji i zadnji ih zadrže', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await db.exec(`INSERT INTO javni_tipovi (naziv, kljuc, nazivi) VALUES
    ('Branik', 'branik', ARRAY['Branik','Branici','Odbojnik','Bamper']),
    ('Prednji branik', 'prednji-branik', ARRAY['Prednji branik','Prednji odbojnik']),
    ('Zadnji branik', 'zadnji-branik', ARRAY['Zadnji branik'])`);
  const rez = await db.transaction(tx => dodajSinonime(tx, [['Zadnji branik', 'Zadnji odbojnik'], ['Prednji branik', 'Odbojnik prednji']], 'v2',
    [['Branik', 'Branik', 'Branici', 'Odbojnik', 'Bamper']]));
  assert.deepEqual(rez, { tipova: 3, naziva: 2, uklonjeno: 3 });
  const tipovi = Object.fromEntries((await db.query('SELECT naziv, nazivi FROM javni_tipovi')).rows.map(r => [r.naziv, r.nazivi]));
  assert.deepEqual(tipovi, {
    'Branik': ['Branik'],
    'Prednji branik': ['Prednji branik', 'Prednji odbojnik', 'Odbojnik prednji'],
    'Zadnji branik': ['Zadnji branik', 'Zadnji odbojnik'],
  });
  assert.equal(UKLONI.length, 7, 'lista UKLONI ne smije biti prazna');
  for (const [glavni, ...ostali] of UKLONI) {
    const grupa = SINONIMI.find(g => slugify(g[0]) === slugify(glavni));
    for (const n of ostali) assert.ok(!grupa || !grupa.some(x => slugify(x) === slugify(n)), n + ' je i dalje u listi za ' + glavni);
  }
});

test('Prava lista UKLONI skida nazive s opšteg Branika', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await db.exec(`INSERT INTO javni_tipovi (naziv, kljuc, nazivi) VALUES
    ('Branik', 'branik', ARRAY['Branik','Branici','Odbojnik','Bamper']),
    ('Glavčina', 'glavcina', ARRAY['Glavčina','Rukavac','Nosač točka'])`);
  const rez = await db.transaction(tx => dodajSinonime(tx));
  assert.equal(rez.uklonjeno, 5);
  const tipovi = Object.fromEntries((await db.query('SELECT naziv, nazivi FROM javni_tipovi')).rows.map(r => [r.naziv, r.nazivi]));
  assert.deepEqual(tipovi, { 'Branik': ['Branik'], 'Glavčina': ['Glavčina'] });
});
