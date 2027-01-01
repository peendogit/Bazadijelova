import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { uveziDijelove } from '../lib/uvoz.js';
import { pregled, izmjena } from '../lib/uparivanje.js';
import { ponudaVozila } from '../lib/donori.js';

test('Izuzetak, pravilo otpada, pregled i ponovni uvoz', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES ('A','a',true,now()),('B','b',true,now());
    INSERT INTO marke(naziv,slug) VALUES ('Volkswagen','volkswagen'),('Audi','audi');
    INSERT INTO modeli(marka_id,naziv,slug) VALUES(1,'Golf','golf'),(2,'A4','a4');
    INSERT INTO generacije(model_id,naziv,slug) VALUES(1,'Golf VI','6'),(1,'Golf VII','7'),(2,'A4 B8','8');`);
  const dio = (sifra,vehicleId) => ({sifra,vehicleId,marka:'VW',model:'Golf VI',generacija:'Golf VI',naziv:'Far'});
  const uvoz = (o,rows) => db.transaction(tx=>uveziDijelove(tx,o,rows,{izvor:'api'}));
  const lista = [dio('1','v-1'),dio('2','v-1'),dio('3','v-2')];
  await uvoz(1,lista);
  await uvoz(2,lista);
  const izvor = (await pregled(db,1)).stavke[0];
  assert.equal(izvor.nivo,2);
  const auto = (await pregled(db,1,izvor.kljuc)).stavke.find(v=>v.izvor_id==='v-1');
  const radi = (kljuc,generacija,potvrda,otpad=1) => db.transaction(tx=>izmjena(tx,otpad,null,{kljuc,generacija,potvrda}));
  const snimi = async (k,g) => radi(k,g,(await radi(k,g)).potvrda);
  const prvi = await radi(izvor.kljuc,2);
  assert.equal(prvi.vozila,2);
  await snimi(auto.kljuc,3);
  await assert.rejects(radi(izvor.kljuc,2,prvi.potvrda),/promijenjeni/);
  await assert.rejects(radi(auto.kljuc,3,undefined,2),/Nema/);
  assert.equal((await radi(izvor.kljuc,2)).dijelova,1);
  await snimi(izvor.kljuc,2);
  await uvoz(1,[...lista,dio('4','v-3'),dio('5','v-1')]);
  const stanje = async o => (await db.query('SELECT generacija_id FROM dijelovi WHERE otpad_id=$1 ORDER BY vanjska_sifra',[o])).rows.map(r=>r.generacija_id);
  assert.deepEqual(await stanje(1),[3,3,2,2,3]);
  assert.deepEqual(await stanje(2),[1,1,1]);
  assert.equal((await ponudaVozila(db,null,null,'Audi'))[0].broj,3);
  await snimi(auto.kljuc,null);
  assert.deepEqual(await stanje(1),[2,2,2,2,2]);
  await snimi(izvor.kljuc,null);
  assert.deepEqual(await stanje(1),[1,1,1,1,1]);
  assert.equal((await pregled(db,1)).istorija.length,4);
});

test('Sigurno prepoznato se potvrđuje samo, nesigurno ostaje u pregledu, ručno se ne dira', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES ('A','a',true,now());
    INSERT INTO marke(naziv,slug) VALUES ('Mazda','mazda'),('Honda','honda');
    INSERT INTO modeli(marka_id,naziv,slug) VALUES(1,'CX-5','cx-5'),(2,'Civic','civic');
    INSERT INTO generacije(model_id,naziv,slug,od_god,do_god,nazivi_izvora) VALUES
      (1,'CX-5 KE','ke',2012,2014,'{CX-5}'),(1,'CX-5 KE facelift','ke-fl',2015,2017,'{CX-5}'),
      (2,'Civic IX','9',2012,2017,'{Civic}'),(2,'Civic X','10',2017,2020,'{Civic}');`);
  // Kao iz programa: godište je početak raspona "(11-15)", godinu prije kataloga.
  const dio = (sifra,marka,model,vozilo,vehicleId) => ({sifra,vehicleId,marka,model,generacija:model,vozilo,godiste:2000+Number(vozilo.match(/\((\d\d)/)[1]),naziv:'Far'});
  const lista = [dio('1','Mazda','CX-5','CX-5 (11-15)','v-1'),dio('2','Mazda','CX-5','CX-5 (11-15)','v-2'),
    dio('3','Honda','Civic','Civic (15-20)','v-3')];
  const uvoz = rows => db.transaction(tx=>uveziDijelove(tx,1,rows,{izvor:'api'}));
  const stanje = async () => (await db.query(`SELECT vanjska_sifra s,generacija_id g,auto_gen a,sigurnost,rucno_vozilo r
    FROM dijelovi ORDER BY vanjska_sifra`)).rows;
  await uvoz(lista);
  let s = await stanje();
  assert.deepEqual(s.map(r=>[r.g,r.sigurnost]),[[1,'visoka'],[1,'visoka'],[null,'srednja']]);
  assert.equal(s[2].a,4, 'Civic ima prijedlog, ali dvije godine razlike traže pregled');

  // Stari uvoz je CX-5 ostavio nepotvrđen: sljedeća sinhronizacija ga potvrdi.
  await db.query(`UPDATE dijelovi SET generacija_id=NULL,sigurnost='srednja',uvoz_otisak='staro',model_izvora='CX-5' WHERE vanjska_sifra IN ('1','2')`);
  await uvoz(lista);
  assert.deepEqual((await stanje()).map(r=>r.g),[1,1,null]);

  // Ručna ispravka jednog vozila ostaje i poslije ponovnog uvoza.
  const radi = (kljuc,generacija,potvrda) => db.transaction(tx=>izmjena(tx,1,null,{kljuc,generacija,potvrda}));
  const izvor = (await pregled(db,1)).stavke.find(r=>r.kljuc.includes('CX-5'));
  const auto = (await pregled(db,1,izvor.kljuc)).stavke.find(v=>v.izvor_id==='v-2');
  await radi(auto.kljuc,2,(await radi(auto.kljuc,2)).potvrda);
  await uvoz(lista);
  s = await stanje();
  assert.deepEqual(s.map(r=>[r.g,r.r]),[[1,false],[2,true],[null,false]]);
});

test('Dijelovi koji su već čekali u pregledu potvrde se kad je isti naziv sigurno uparen', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES ('A','a',true,now());
    INSERT INTO marke(naziv,slug) VALUES ('Mercedes-Benz','mercedes-benz');
    INSERT INTO modeli(marka_id,naziv,slug) VALUES(1,'ML','ml');
    INSERT INTO generacije(model_id,naziv,slug,od_god,do_god,nazivi_izvora) VALUES
      (1,'ML W164','w164',2005,2008,'{ML W164}'),(1,'ML W164 facelift','w164-fl',2008,2011,'{ML W164}');`);
  const dio = (sifra,vozilo,vehicleId) => ({sifra,vehicleId,marka:'Mercedes',model:'ML W164',generacija:'ML W164',vozilo,
    godiste:2000+Number(vozilo.match(/\((\d\d)/)[1]),naziv:'Far'});
  const uvoz = rows => db.transaction(tx=>uveziDijelove(tx,1,rows,{izvor:'program',potpuno:true}));
  // 1, 2, 3: isto vozilo; 4: facelift; 5: ručno ispravljeno vozilo
  await uvoz([dio('1','ML W164 (05-08)','v-1'),dio('2','ML W164 (05-08)','v-1'),dio('3','ML W164 (05-08)','v-2'),
    dio('4','ML W164 (08-11)','v-3'),dio('5','ML W164 (05-08)','v-4')]);
  const radi = (kljuc,generacija,potvrda) => db.transaction(tx=>izmjena(tx,1,null,{kljuc,generacija,potvrda}));
  const izvor = (await pregled(db,1)).stavke.find(r=>r.kljuc.includes('(05-08)'));
  const v4 = (await pregled(db,1,izvor.kljuc)).stavke.find(v=>v.izvor_id==='v-4');
  await radi(v4.kljuc,2,(await radi(v4.kljuc,2)).potvrda);
  // Stanje kao na sajtu: ranije procijenjeni pa prodani ili zaostali dijelovi bez generacije.
  await db.query(`UPDATE dijelovi SET generacija_id=NULL,sigurnost='srednja' WHERE vanjska_sifra IN ('2','3','4')`);
  await db.query(`UPDATE dijelovi SET status='prodan',kolicina=0,uvoz_otisak=NULL WHERE vanjska_sifra IN ('2','3')`);
  await db.query(`UPDATE dijelovi SET godiste=CASE WHEN vanjska_sifra='2' THEN 2012 END WHERE vanjska_sifra IN ('2','3')`);
  // Dio 2 ima pogrešno godište, ali isti donor i prijedlog kao potvrđeni dio 1.
  assert.equal((await pregled(db,1)).stavke.find(r=>r.kljuc===izvor.kljuc).neupareno,2);
  // Novi uvoz sadrži samo dijelove na stanju (1, 4, 5).
  const rez = await uvoz([dio('1','ML W164 (05-08)','v-1'),dio('4','ML W164 (08-11)','v-3'),dio('5','ML W164 (05-08)','v-4')]);
  const s = (await db.query(`SELECT vanjska_sifra s,generacija_id g,rucno_vozilo r FROM dijelovi ORDER BY vanjska_sifra`)).rows;
  assert.deepEqual(s.map(r=>[r.s,r.g,r.r]),[['1',1,false],['2',1,false],['3',1,false],['4',2,false],['5',2,true]]);
  assert.equal(rez.potvrdjeno,3);
  await db.query(`UPDATE dijelovi SET generacija_id=NULL,sigurnost='srednja',godiste=2012 WHERE vanjska_sifra='3'`);
  assert.equal((await uvoz([dio('1','ML W164 (05-08)','v-1')])).potvrdjeno,0,
    'odstupanje iz v-1 ne smije potvrditi v-2 pri narednom uvozu');
  await db.query(`UPDATE dijelovi SET godiste=2007 WHERE vanjska_sifra='3'`);
  assert.equal((await uvoz([dio('1','ML W164 (05-08)','v-1')])).potvrdjeno,1);
  const ml = (await pregled(db,1)).stavke.filter(r=>r.kljuc.includes('ML W164'));
  assert.ok(ml.every(r=>r.trenutno.every(id=>id!==null)), 'u pregledu nema više neuparenih ML W164');
});

test('Jednoznačan raspon prepoznaje stare prijedloge bez aktivnog uzorka i čuva sukobe', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren) VALUES ('A','a',true),('B','b',true);
    INSERT INTO marke(naziv,slug) VALUES ('Audi','audi'),('Škoda','skoda');
    INSERT INTO modeli(marka_id,naziv,slug) VALUES (1,'A6','a6'),(2,'Octavia','octavia');
    INSERT INTO generacije(model_id,naziv,slug,od_god,do_god,nazivi_izvora) VALUES
      (1,'A6 C7','c7',2011,2015,'{"A6 4G"}'),
      (2,'Octavia III','iii',2013,2017,'{"Octavia A7"}'),
      (2,'Octavia III facelift','iii-fl',2017,2020,'{"Octavia A7"}');
    INSERT INTO dijelovi(otpad_id,naziv,izvor_vozila,auto_gen,godiste) VALUES
      (1,'A','m:Audi · A6 4G · A6 4G (11-15)',1,2013),
      (1,'B','m:Skoda · Octavia A7 · Octavia A7 (13-17)',2,NULL),
      (1,'C','m:Skoda · Octavia A7 · Octavia A7 (13-17)',2,2020),
      (1,'D','m:Skoda · Octavia A7 · Octavia A7 (13-17)',3,2017),
      (1,'F','m:Audi · A6 4G · A6 4G (10-14)',1,2010),
      (1,'G','m:Audi · A6 4G · A6 4G (10-14)',1,2018),
      (1,'H','m:Skoda · Octavia A7 · Octavia A7 (13-17)',2,0),
      (2,'E','m:Audi · A6 4G · A6 4G (11-15)',1,2013);`);
  const uvoz = () => db.transaction(tx=>uveziDijelove(tx,1,[{sifra:'x',naziv:'Far'}]));
  assert.equal((await uvoz()).potvrdjeno,4);
  assert.equal((await uvoz()).potvrdjeno,0);
  const {rows}=await db.query('SELECT generacija_id FROM dijelovi WHERE izvor_vozila IS NOT NULL ORDER BY naziv');
  assert.deepEqual(rows.map(r=>r.generacija_id),[1,2,null,null,null,1,null,2]);
});

test('BMW po kodu i rasponu, potvrda jednog prijedloga i zaštita od zastarjelog klika', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren) VALUES ('A','a',true);
    INSERT INTO marke(naziv,slug) VALUES ('BMW','bmw');
    INSERT INTO modeli(marka_id,naziv,slug) VALUES (1,'Serija 3','3');
    INSERT INTO generacije(model_id,naziv,slug,kod,od_god,do_god,nazivi_izvora) VALUES
      (1,'3 E90','e90','E90',2005,2008,'{"3 E90"}'),
      (1,'3 E46','e46','E46',1998,2001,'{"3 E46"}'),
      (1,'3 E46 LCI','e46-fl','E46',2001,2005,'{"3 E46"}');
    INSERT INTO dijelovi(otpad_id,naziv,izvor_vozila,auto_gen,godiste) VALUES
      (1,'A','m:BMW · 3 E90 · 3 E90 (04-10)',1,2004),
      (1,'B','m:BMW · 3 E46 · 3 E46 (97-03)',2,1997),
      (1,'C','m:BMW · 3 E90 · 3 E90 (04-10)',1,2010);`);
  const uvoz = () => db.transaction(tx=>uveziDijelove(tx,1,[{sifra:'x',naziv:'Far'}]));
  assert.equal((await uvoz()).potvrdjeno,2);
  const kljuc='m:BMW · 3 E90 · 3 E90 (04-10)';
  const klik = (generacija,potvrdiPrijedlog) => db.transaction(tx=>izmjena(tx,1,null,{kljuc,generacija,potvrdiPrijedlog}));
  await assert.rejects(klik(2,1),/jednoznačan/);
  await assert.rejects(klik(1,2),/jednoznačan/);
  assert.ok((await klik(1,1)).ok);
  await assert.rejects(klik(1,1),/jednoznačan/);
  await uvoz();
  const red=(await pregled(db,1)).stavke.find(r=>r.kljuc===kljuc);
  assert.equal(red.pravilo,1);
  assert.equal(red.neupareno,0);
});
