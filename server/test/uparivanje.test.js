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
