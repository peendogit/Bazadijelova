import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { vozila, opcije, ponuda } from '../lib/tockovi.js';
import { uveziDijelove } from '../lib/uvoz.js';
import { povuciSve, StraniceUvoza } from '../lib/izvor.js';

test('Točkovi: CSV, odgovarajuće mjere, odvojene zalihe i ponovni uvoz', async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  await db.exec("INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno) VALUES ('Test','test',true,now())");
  assert.equal(vozila.length,1771);
  assert.equal(new Set(vozila.map(v=>v.id)).size,1771);
  const golf=vozila.find(v=>v.naziv==='Golf VI');
  assert.equal(golf.raspored,'5x112');
  assert.equal(golf.centar,57.1);
  const felna=(id,center,type='Čelične felne')=>({id,kind:'rim',type,center,bolts:'5 X 112',width:'6,5J',diameter:16,images:[]});
  const guma={id:1,kind:'tire',width:205,profile:55,diameter:16,qty:4,season:'Zimska',images:[]};
  async function uvoz(wheels) {
    const rows=await povuciSve('https://example.org','',null,async()=>({ok:true,json:async()=>({
      items:[{id:1,available:true,type:'Senzor pritiska guma'}],...(wheels?{wheels}:{}),next:null
    })}),new StraniceUvoza());
    return db.transaction(tx=>uveziDijelove(tx,1,rows,{potpuno:true,izvor:'program'}));
  }
  const sve=[felna(1,'57,1'),felna(2,66.6),felna(3,54),felna(4,null),felna(5,57.1,'Rezervni točak'),guma];
  const stanje = async () => (await db.query('SELECT stanje_programa FROM uvozi ORDER BY id DESC LIMIT 1')).rows[0].stanje_programa;
  await uvoz(sve);
  assert.deepEqual(await stanje(),{dijelovi:1,tockovi:6});
  const lista=f=>ponuda(db,{tocak:'felne',...f});
  assert.equal((await lista({})).ukupno,4);
  assert.deepEqual((await lista({vozilo:golf.id})).dijelovi.map(x=>x.rang),[1,2,3]);
  assert.equal((await lista({proizvodjac:'Volkswagen'})).ukupno,3);
  assert.equal((await lista({tocak:'rezervni'})).ukupno,1);
  assert.equal((await lista({tocak:'gume',precnik:'R16',profil:55})).dijelovi[0].komada,'4');
  assert.deepEqual((await opcije(db,'felne')).polja.sirina_j,['6.5']);
  assert.equal((await uvoz(sve)).nepromijenjenih,7);
  await uvoz();
  assert.deepEqual(await stanje(),{dijelovi:1,tockovi:null});
  assert.equal((await lista({})).ukupno,4);
  await uvoz([felna(1,60)]);
  assert.equal((await lista({})).ukupno,1);
  assert.equal((await lista({centar:'60'})).ukupno,1);
  await db.exec('UPDATE otpadi SET odobren=false');
  assert.equal((await lista({})).ukupno,0);
});
