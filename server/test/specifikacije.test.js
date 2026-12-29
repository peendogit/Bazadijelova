import { nazivVozila, litre } from '../../model.mjs';
import { internetId, procitajInternetId, prefiksOtpada } from '../../internet-id.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pool, primijeniSemu, q } from '../db/index.js';
import { mapirajDio } from '../lib/izvor.js';
import { uveziDijelove } from '../lib/uvoz.js';
import { specifikacije, dopuniSpecifikacije, izOpisa } from '../lib/specifikacije.js';
import javno from '../routes/javno.js';

const primjer = 'Kod boje: C5F Mjenjač: Manuelni 6 brz. (KRM) Karoserija: Limuzina Pogon: Prednji Šifra u otpadu: C4JG';
const spec = { kod_boje: 'C5F', mjenjac: 'Manuelni', broj_brzina: '6', kod_mjenjaca: 'KRM',
  karoserija: 'Limuzina', pogon: 'Prednji', interna_sifra: 'C4JG' };

test('izdvajanje iz opisa čuva napomenu', () => {
  assert.deepEqual(izOpisa('Originalni dio\n' + primjer), { podaci: spec, opis: 'Originalni dio' });
});

test('Euro norma je neobavezna i prihvata samo Euro 2 do Euro 7', () => {
  for (const euro_norma of [null, '', 'Euro 1', 8]) assert.deepEqual(specifikacije({euro_norma}), {});
  for (const euro_norma of [2,3,4,5,6,7])
    assert.equal(specifikacije({euro_norma}).euro_norma, 'Euro ' + euro_norma);
});

test('odvojeni otpadi, stalni internet ID i cijena dostave', async t => {
  const db = new PGlite();
  const staro = pool.query;
  pool.query = (sql, p) => p ? db.query(sql, p) : db.exec(sql);
  t.after(async () => { pool.query = staro; await db.close(); });
  await primijeniSemu();
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES
    ('A','a',true,now()), ('B','b',true,now());
    INSERT INTO kurirske_sluzbe(otpad_id,naziv) VALUES(1,'Brza pošta');
    INSERT INTO kurir_cijene(sluzba_id,do_kg,cijena_km) VALUES(1,2,5),(1,10,12);`);
  const red = mapirajDio({id: 44, available:true, type:'Vrata', internal:'C4JG', gearbox:'Manuelni',
    gears:6, gearboxCode:'KRM', body:'Limuzina', drive:'Prednji', note:'Kod boje: C5F'}, '');
  await uveziDijelove(db,1,[{...red,tezina:5}],{izvor:'program'});
  await uveziDijelove(db,2,[{sifra:'44',naziv:'Far',interna_sifra:'C4JG'}],{izvor:'api'});
  await uveziDijelove(db,1,[{...red,tezina:5,cijena:55}],{izvor:'program'});
  const app = {};
  const api = (path, query={},params={},body={}) => new Promise((resolve,reject) => {
    const handler = javno.stack.find(s=>s.route?.path===path).route.stack.at(-1).handle;
    handler({app,query,params,body,headers:{'user-agent':'curl'},get:()=> 'curl'}, {
      json:resolve,
      set(k,v) {
        assert.equal(k,'Cache-Control');
        assert.match(v,/^public, max-age=\d+$/);
        return this;
      },
      type(t) { assert.equal(t,'json'); return this; },
      send(tekst) { resolve(JSON.parse(tekst)); }
    },reject);
  });
  const lista = query => api('/dijelovi',query);
  const puni = internetId(1, 1);
  assert.equal((await lista({internet_id:'AA-00001'})).ukupno, 0);
  assert.equal((await lista({oznaka:'AA-00001'})).ukupno, 0);
  assert.deepEqual((await lista({oznaka:puni.toLowerCase()})).dijelovi.map(d => d.id), [1]);
  assert.equal((await lista({internet_id:internetId(2, 2)})).ukupno, 1);
  assert.equal((await lista({oznaka:internetId(1, 2)})).ukupno, 0);
  assert.equal((await lista({internet_id:internetId(2, 1)})).ukupno, 0);
  const oba = await lista({sifra:'c4jg'});
  assert.equal(oba.ukupno,2);
  assert.equal((await lista({internet_id:puni.toLowerCase()})).dijelovi[0].naziv,'Vrata');
  assert.equal((await lista({internet_id:internetId(2, 2)})).dijelovi[0].naziv,'Far');
  assert.equal((await lista(spec)).ukupno,1);
  assert.equal((await lista({broj_brzina:'5'})).ukupno,0);
  assert.equal((await lista({sifra:'44'})).ukupno,0);
  assert.equal((await lista({oznaka:'c4jg'})).ukupno,2);
  await q('UPDATE dijelovi SET oem_norm=$1 WHERE id=2',[puni.replace('-', '')]);
  assert.deepEqual((await lista({oznaka:puni.toLowerCase()})).dijelovi.map(d=>d.id),[1,2]);
  const far = mapirajDio({id:45, euroNorm:"EURO-6", available:true, type:'Far', side:'Lijeva', power:77, displacement:1896,
    year:2011, mileage:120000, engineCode:'BKC', model:'Golf V', vehicle:'Golf V (03-08)', note:'Dio ima oštećenje (pogledajte slike).\nDrugi kat. broj: AB 987'}, '');
  await uveziDijelove(db,1,[far],{izvor:'program'});
  assert.equal((await lista({euro_norma:'Euro 6'})).ukupno, 1);
  assert.equal((await lista({euro_norma:'Euro 5'})).ukupno, 0);
  assert.equal((await lista({})).ukupno, 3);
  const predlozi = q => api('/oem-prijedlozi', {q});
  assert.deepEqual(await predlozi('ab-9'), []);
  assert.deepEqual(await predlozi('ab-98'), ['AB987']);
  await db.exec("UPDATE dijelovi SET oem_norm='AB987' WHERE id=1");
  assert.deepEqual(await predlozi('AB98'), ['AB987']);
  await db.exec("UPDATE dijelovi SET oem_norm='AB981' WHERE id=1");
  assert.deepEqual(await predlozi('AB98'), ['AB981','AB987']);
  await db.exec("UPDATE dijelovi SET oem_norm=NULL WHERE id=1");
  const filteri = await api('/filteri');
  assert.deepEqual(await api('/filteri'),filteri);
  assert.deepEqual(filteri.strane,[{tip:'Far',strana:'Lijeva'}]);
  const [oglas] = (await lista({oznaka:'AB987'})).dijelovi;
  const detalj = await api('/dijelovi/:id',{}, {id:String(oglas.id)});
  assert.equal(detalj.dostava_na_upit, true);
  assert.equal(nazivVozila(oglas), 'Golf V (03-08)');
  assert.equal(nazivVozila(detalj), 'Golf V (03-08)');
  assert.equal((await lista({model:'Golf V (03-08)'})).ukupno, 1);
  assert.equal((await api('/postarina', {}, {}, {stavke:[1,oglas.id]}))[0].nepoznato, 1);
  assert.equal(detalj.spec.kw,'77');
  assert.ok(!detalj.motor.includes('kW'));
  assert.equal(detalj.spec.drugi_oem,'AB 987');
  assert.equal(filteri.modeli[0][1], 'Golf V');
  const uslovi = {model:'Golf', kw:'77', ccm:'1896', kod_motora:'BKC', stanje:'C', oznaka:'AB987',
    godiste_od:'2010',godiste_do:'2011',km_do:'120000',strana_dijela:'Lijeva'};
  assert.equal((await lista(uslovi)).ukupno,1);
  for (const [k,v] of Object.entries({kw:'7',godiste_od:'2012',godiste_do:'2010',strana_dijela:'Desna'}))
    assert.equal((await lista({...uslovi,[k]:v})).ukupno,0);
  await db.exec('UPDATE dijelovi SET spec=NULL WHERE id=1');
  await dopuniSpecifikacije(q);
  const d = await api('/dijelovi/:id',{}, {id:'1'});
  assert.deepEqual(d.spec,spec);
  assert.equal(d.dostava_na_upit, false);
  assert.equal(d.postarina[0].cijena_km,12);
  assert.ok(!('tezina' in d || 'tezina_kg' in d));
  const [paket] = await api('/postarina',{}, {},{stavke:[1]});
  assert.equal(paket.opcije[0].cijena_km,12);
  assert.ok(!('tezina_kg' in paket));

  await db.exec("INSERT INTO marke(naziv,slug) VALUES ('Mercedes-Benz','mercedes-benz'),('Volkswagen','volkswagen')");
  await uveziDijelove(db,1,[
    {sifra:'51',naziv:'Far',marka:'Mercedes',model:'E W212'},
    {sifra:'52',naziv:'Far',marka:'VW',model:'Golf 6'},
    {sifra:'53',naziv:'Far',marka:'VW',model:'Golf 5'},
    {sifra:'54',naziv:'Far',marka:'Mazda',model:'CX-5'},
  ],{izvor:'api'});
  for (const model of ['Mercedes W212','Mercedes-Benz E W212','vw golf 6','Volkswagen Golf 6','Mazda CX-5'])
    assert.equal((await lista({model})).ukupno,1,model);
  assert.equal((await lista({model:'VW'})).ukupno,2);
  assert.equal((await lista({marka:'izvor:Mazda'})).ukupno,1);
});

test('Prefiks je jedinstven po otpadu i ne zavisi od dijela', () => {
  assert.equal(internetId(12345, 12), 'AL12345');
  assert.equal(internetId(45678, 12), 'AL45678');
  assert.equal(internetId(1, 1), 'AA00001');
  assert.equal(prefiksOtpada(676), 'ZZ');
  assert.equal(prefiksOtpada(677), 'AAA');
  for (const otpadId of [1, 2, 676, 677, 18252, 18253, 2147483647]) {
    for (const id of [1, 99999, 100000, 2000000, 2147483647]) {
      const kod = internetId(id, otpadId);
      assert.deepEqual(procitajInternetId(kod.toLowerCase()), { id, otpadId });
    }
  }
  for (const kod of ['AL-12345', 'AL–12345', 'AL—12345', 'AL 12345', 'C4JG', 'ABC23', '12345', 'AA00000', 'AA000001', 'ZZZZZZZ12345', 'AA2147483648'])
    assert.equal(procitajInternetId(kod), null);
});

test('Litri i raspon generacije za prikaz vozila', () => {
  assert.equal(litre('4200'), '4.2');
  assert.equal(litre(1968), '2.0');
  assert.equal(litre(null), '');
  const d = { marka: 'Ford', generacija: 'Focus III', od_god: 2011, do_god: 2018 };
  assert.equal(nazivVozila(d), 'Ford Focus III (2011–2018)');
  assert.equal(nazivVozila({...d, spec:{vozilo:'Focus 3 [restyling] (14-18)'}}), 'Ford Focus 3 [restyling] (14-18)');
  assert.equal(nazivVozila({marka:'Mazda', model:'CX-5'}), 'Mazda CX-5');
});
