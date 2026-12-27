import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { mapirajDio } from '../lib/izvor.js';
import { uveziDijelove } from '../lib/uvoz.js';
import { ponudaVozila } from '../lib/donori.js';

test('Donori su odvojeni po otpadu i vozilu, bez spajanja po modelu', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url),'utf8'));
  await db.exec("INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES('A','a',true,now()),('B','b',true,now())");
  const dio = (id,vehicleId) => mapirajDio({ id, vehicleId, available:true, make:'VW', model:'Golf', type:'Far', donor:{year:2014} }, '');
  const uvoz = (o,rows) => db.transaction(tx => uveziDijelove(tx,o,rows,{izvor:'program'}));
  await uvoz(1,[dio(1,'a'),dio(2,'a'),dio(3,'b'),dio(4)]);
  await uvoz(2,[dio(1,'a')]);
  const lista = () => ponudaVozila(db,null,null,'golf');
  assert.deepEqual((await lista()).map(v=>v.broj),[1,1,2]);
  await uvoz(1,[dio(1,'b')]);
  assert.deepEqual((await lista()).map(v=>v.broj),[1,2,1]);
  await db.exec("UPDATE otpadi SET odobren=false WHERE id=2; UPDATE dijelovi SET status='prodan' WHERE vanjska_sifra='2'");
  assert.deepEqual((await lista()).map(v=>v.broj),[2]);
});

test('Galerija se preuzima po vozilu, filteri i redoslijed koriste datum shopa', async t=>{
  const { povuciSve, StraniceUvoza } = await import('../lib/izvor.js');
  const { opcijeDonora } = await import('../lib/donori.js');
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url),'utf8'));
  await db.exec("INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES('A','a',true,now())");
  const images = ['https://example.org/1.jpg','https://example.org/2.jpg'];
  const items = [1,2].map(id=>({id,available:true,type:'Far',make:'VW',model:'Golf',vehicleId:'v-'+id,donor:{image:images[0]}}));
  const vehicles = items.map(v=>({vehicleId:v.vehicleId,images,addedAt:1700000000000-v.id,displacement:1598}));
  const stranice = [{items:items.slice(0,1),vehicles,next:1},{items:items.slice(1),vehicles,next:null}];
  const rows = await povuciSve('https://example.org','',null,
    async()=>({ok:true,json:async()=>stranice.shift()}),new StraniceUvoza());
  assert.equal(rows.length,2);
  await db.transaction(tx=>uveziDijelove(tx,1,rows,{izvor:'program'}));
  const ponovo = await db.transaction(tx=>uveziDijelove(tx,1,rows,{izvor:'program',potpuno:true}));
  assert.equal(ponovo.nepromijenjenih,2);
  assert.equal(ponovo.prodanih,0);
  const lista = await ponudaVozila(db,null,null,'Golf','VW');
  assert.equal(lista[0].id,1);
  assert.equal(lista[0].ukupno,2);
  assert.equal(lista[0].podaci.slike,undefined);
  assert.equal((await opcijeDonora(db)).length,1);
  assert.equal((await ponudaVozila(db,null,1,''))[0].id,2);
  assert.equal((await ponudaVozila(db,null,null,'','Audi')).length,0);
  const [v] = await ponudaVozila(db,1,null,'');
  assert.deepEqual(v.podaci.slike,images);
  assert.equal(v.podaci.ccm,1598);
  await db.exec(`INSERT INTO marke(naziv,slug) VALUES ('VW','vw');
    INSERT INTO modeli(marka_id,naziv,slug) SELECT id,'Golf','golf' FROM marke WHERE slug='vw';
    INSERT INTO generacije(model_id,naziv,slug,od_god,do_god)
      SELECT id,'Golf V','golf-v',2004,2008 FROM modeli WHERE slug='golf';
    UPDATE donori SET katalog_gen=(SELECT id FROM generacije WHERE slug='golf-v')`);
  const [opcija] = await opcijeDonora(db);
  assert.deepEqual([opcija.generacija,opcija.od_god,opcija.do_god],['Golf V',2004,2008]);
  assert.equal((await ponudaVozila(db,null,null,opcija.generacija,'VW')).length,2);
  await db.exec(`INSERT INTO generacije(model_id,naziv,slug,od_god,do_god)
      SELECT id,'Golf VI','golf-vi',2008,2012 FROM modeli WHERE slug='golf';
    UPDATE donori SET katalog_gen=(SELECT id FROM generacije WHERE slug='golf-vi') WHERE id=2`);
  assert.deepEqual((await ponudaVozila(db,null,null,'Golf V','VW')).map(v=>v.id),[1]);
  assert.deepEqual((await ponudaVozila(db,null,null,'golf vi')).map(v=>v.id),[2]);
  assert.equal((await ponudaVozila(db,null,null,'Golf'))[0].ukupno,2);
  assert.equal((await ponudaVozila(db,null,1,'Golf V','VW')).length,0);
});
