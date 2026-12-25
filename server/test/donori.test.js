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
