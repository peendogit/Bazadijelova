import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { duplikati, nadzor, pregled, mjeriPretragu } from '../lib/nadzor.js';
import { EventEmitter } from 'node:events';

test('Nadzor ograničava period i ne pamti vrijednosti filtera', () => {
  const res = new EventEmitter();
  res.statusCode = 200;
  mjeriPretragu({method:'GET',path:'/donori',query:{q:'tajni unos'}},res,()=>{});
  res.emit('finish');
  assert.ok(pregled().rute.some(r=>r.ruta==='Vozila'));
  assert.ok(!JSON.stringify(pregled()).includes('tajni unos'));
  const p = pregled([300,301,20].map((ms,i)=>({ms,status:i===1?500:200,vrijeme:i===2?0:4000000})),4000001);
  assert.deepEqual([p.broj,p.spori,p.p95,p.greske],[2,1,301,1]);
});

test('Duplikati se grupišu samo među aktivnim oglasima istog otpada', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES
    ('A','a',true,now()),('B','b',true,null);
    INSERT INTO dijelovi(otpad_id,naziv,spec,slike,kolicina,oem) VALUES
    (1,'Far','{"interna_sifra":"ab"}','{x}',1,'123'),
    (1,'Far','{"interna_sifra":" AB "}','{y}',1,'123'),
    (1,'far','{}','{x}',1,'123'),
    (1,'Far','{}','{x}',0,'123'),
    (1,'Maska','{}','{x}',1,'123'),
    (2,'Far','{"interna_sifra":"ab"}','{x}',1,'123')`);
  const q=db.query.bind(db);
  const n=await nadzor(q);
  assert.equal(n.otpadi.filter(o=>o.svjez).length,1);
  assert.ok(n.indeksi.some(i=>i.spreman));
  for (const vrsta of ['sifra','slika']) {
    const d=await duplikati(q,1,vrsta,1);
    assert.equal(d.ukupno,1);
    assert.deepEqual(d.grupe[0].oglasi.map(o=>o.id),[vrsta==='slika'?3:2,1]);
    assert.equal((await duplikati(q,2,vrsta,1)).ukupno,0);
    assert.equal((await duplikati(q,1,vrsta,2)).grupe.length,0);
  }

  await db.exec(`INSERT INTO dijelovi(otpad_id,naziv,spec,slike)
    VALUES (2,'Far','{"interna_sifra":"AB"}','{x}')`);
  for (const vrsta of ['sifra','slika']) {
    const svi = await duplikati(q,null,vrsta,1);
    assert.equal(svi.ukupno,2);
    assert.deepEqual(svi.grupe.map(g=>[g.otpad_id,g.otpad,g.broj]),[[2,'B',2],[1,'A',2]]);
    assert.equal((await duplikati(q,1,vrsta,1)).ukupno,1);
  }
});
