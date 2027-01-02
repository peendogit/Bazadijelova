import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { pool } from '../db/index.js';
import auth from '../routes/auth.js';
import kupac from '../routes/kupac.js';
import { promijeniStatus } from '../lib/prodaja.js';

test('Ponude za spisak dijelova', async t=>{
  const env=process.env;
  process.env={...env,TELEGRAM_BOT_TOKEN:'',NODE_ENV:'test',JWT_SECRET:randomBytes(32).toString('hex')};
  t.after(()=>{process.env=env;});
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url),'utf8'));
  const lozinka=randomBytes(20).toString('hex');
  await db.exec(`INSERT INTO otpadi(naziv,slug,odobren,stanje_potvrdjeno,telegram_chat_id) VALUES
    ('A','a',true,now(),'123'),('B','b',true,now(),'456');
    INSERT INTO dijelovi(otpad_id,naziv,cijena_km) VALUES(1,'Far',0),(1,'Motor',100),(2,'Guma',25);`);
  await db.query(`INSERT INTO korisnici(email,lozinka_hash,uloga,otpad_id) VALUES
    ('o@example.org',$1,'otpad',1),('b@example.org',$1,'otpad',2)`,[await bcrypt.hash(lozinka,4)]);
  const query=async (sql,p)=>{
    const r=await db.query(sql,p);
    return {...r,rowCount:r.affectedRows||r.rows.length};
  };
  t.mock.method(pool,'query',query);
  t.mock.method(pool,'connect',async()=>({query,release(){}}));
  const app=express().use(express.json()).use('/auth',auth).use(kupac)
    .use((e,req,res,next)=>res.status(e.status||500).json({greska:e.message}));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(r=>server.once('listening',r));
  const poziv=async(path,cookie='',body,method=body?'POST':'GET',status=200)=>{
    const r=await fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await r.json();
    assert.equal(r.status,status,path+' '+(data.greska||''));
    return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  const prijava=async email=>(await poziv('/auth/prijava','',{email,lozinka})).cookie;
  const profil={naziv:'Servis',ime:'Test',telefon:'123456789',grad:'Bijeljina',postanski_broj:'76300',adresa:'Ulica'};
  await db.query(`INSERT INTO korisnici(email,lozinka_hash,uloga,servis,provjera)
    VALUES ('k@example.org',$1,'kupac',$2,'odobren'),('d@example.org',$1,'kupac',$2,'odobren')`,
    [await bcrypt.hash(lozinka,4),profil]);
  const o=await prijava('o@example.org'),k=await prijava('k@example.org'),drugi=await prijava('d@example.org');
  await t.test('Pametna nabavka čuva privatnost i odbija zastarjelu ponudu',async()=>{
    await db.exec(`INSERT INTO marke(naziv,slug) VALUES ('Test','test-nab');
      INSERT INTO modeli(marka_id,naziv,slug) SELECT id,'Model','test-nab' FROM marke WHERE slug='test-nab';
      INSERT INTO generacije(model_id,naziv,slug) SELECT id,'Model X','test-nab' FROM modeli WHERE slug='test-nab';
      INSERT INTO dijelovi(otpad_id,naziv,generacija_id) SELECT 1,'Far',id FROM generacije WHERE slug='test-nab'`);
    const {id:dio,generacija_id:gen}=(await db.query('SELECT id,generacija_id FROM dijelovi ORDER BY id DESC LIMIT 1')).rows[0];
    const b={gen,stavke:[{naziv:'Far'},{naziv:'Branik'}],rok:new Date(Date.now()+3600000)};
    assert.equal((await poziv('/nabavka/pregled',k,b)).data.broj,1);
    const path='/nabavka/'+(await poziv('/nabavka',k,{...b,broj:1})).data.id;
    const drugiOtpad=await prijava('b@example.org');
    await poziv(path,drugiOtpad,undefined,'GET',404);
    assert.equal((await poziv('/nabavka',o)).data[0].poruka,true);
    assert.equal((await poziv(path+'/stanje',k)).data.length,1);
    await poziv(path,drugi,undefined,'GET',404);
    assert.equal((await poziv(path,o)).data.telefon,null);
    assert.equal((await poziv(path+'/zaliha/0',o)).data[0].id,dio);
    // Isti model ima osnovnu izvedbu, redizajn sa drugim kodom i noviju generaciju.
    const {rows:[fl,novija]}=await db.query(`INSERT INTO generacije(model_id,naziv,kod,slug)
      SELECT model_id,x.naziv,x.kod,x.slug FROM generacije g CROSS JOIN
      (VALUES ('Model X facelift (X.5)','X5','fl'),('Model XI','XI','novi')) x(naziv,kod,slug)
      WHERE g.id=$1 ORDER BY x.slug RETURNING id`,[gen]);
    const {rows:[far,drugiModel]}=await db.query(`INSERT INTO dijelovi(otpad_id,naziv,generacija_id,oem_norm,spec)
      VALUES(1,'Far LED',$1,'TEST100','{}'),(1,'Far desni',$2,'DRUGI456','{"interna_sifra":"AB-55","drugi_oem":"ZZ 98-76"}'),
      (2,'Far tuđi',$1,'TUĐI','{}') RETURNING id`,[fl.id,novija.id]);
    const zaliha=async(q='')=>(await poziv(path+'/zaliha/0'+q,o)).data;
    assert.deepEqual((await zaliha()).map(x=>x.id),[dio,far.id]);
    assert.equal((await zaliha())[1].srodna,true);
    await db.query('UPDATE nab_zahtjev SET gen=$1 WHERE id=$2',[fl.id,+path.split('/').pop()]);
    assert.deepEqual((await zaliha()).map(x=>x.id),[far.id,dio]);
    await db.query("UPDATE nab_zahtjev SET stavke=jsonb_set(stavke,'{0,oem}',to_jsonb('TEST100'::text)) WHERE id=$1",[+path.split('/').pop()]);
    assert.equal((await zaliha())[0].isti_oem,true);
    for(const q of ['desni%20far','AB-55','drugi%204-56','ZZ9876','AA'+String(drugiModel.id).padStart(5,'0')])
      assert.equal((await zaliha('?q='+q))[0].id,drugiModel.id);
    assert.ok((await zaliha('?sve=1')).some(x=>x.id===drugiModel.id));
    assert.deepEqual(await zaliha('?q=tu%C4%91i'),[]);
    await poziv(path+'/zaliha/0',drugiOtpad,undefined,'GET',404);
    const foto='data:image/jpeg;base64,/9j/2Q==';
    const ponuda={stavke:[{id:dio,cijena:2000,foto},{cijena:1000,slika:foto}],popust:500,dostava:300,uslov:'popust',verzija:0};
    const snimi=(v,status=200)=>poziv(path+'/ponuda',o,v,'PUT',status);
    await snimi({...ponuda,stavke:[{id:3,cijena:2000},null]},409);
    const prije=(await db.query('SELECT count(*) n FROM dijelovi')).rows[0].n;
    await snimi(ponuda);
    const stavke=(await poziv(path,k)).data.razgovori[0].ponuda.stavke;
    assert.equal(stavke[0].id,dio); // Prihvaćen je i artikal bez traženog OEM-a.
    assert.equal(stavke[0].foto,foto);
    assert.equal(stavke[1].slika,foto);
    assert.equal(stavke[1].id,null);
    assert.equal((await db.query('SELECT count(*) n FROM dijelovi')).rows[0].n,prije);
    await snimi({...ponuda,verzija:1},400);
    assert.equal((await poziv('/nabavka',o)).data[0].poruka,false);
    const lista=async()=> (await poziv('/nabavka',k)).data[0];
    assert.equal((await lista()).nova,true);
    await poziv(path+'/1/vidjeno',k,{verzija:1});
    await snimi({...ponuda,verzija:1,dostava:400});
    assert.ok((await lista()).izmjena);
    assert.equal((await poziv('/nabavka/novosti',k)).data.broj,1);
    assert.equal((await poziv(path,k)).data.razgovori[0].prethodna.dostava,300);
    await poziv(path+'/1/vidjeno',k,{verzija:1},'POST',409);
    const izbor=[0,1].map(i=>({otpad:1,i,verzija:2}));
    const naruci={izbor,ukupno:2900,naruci:true};
    await poziv(path+'/izbor',k,naruci,'POST',409);
    await poziv(path+'/1/vidjeno',k,{verzija:2});
    assert.equal((await lista()).izmjena,false);
    await poziv(path+'/1/poruke',o,{tekst:'Koji far?',stavka:0});
    await poziv(path+'/1/poruke',drugi,undefined,'GET',404);
    assert.equal((await poziv(path+'/1/poruke',k)).data[0].tekst,'Koji far?');
    const neprocitano=async ko=>(await poziv('/nabavka/neprocitano',ko)).data;
    const [prva]=await neprocitano(k);
    assert.equal(prva.posiljalac,'A');
    assert.equal(prva.tekst,undefined);
    assert.deepEqual(await neprocitano(drugi),[]);
    assert.deepEqual(await neprocitano(drugiOtpad),[]);
    assert.deepEqual(await neprocitano(o),[]);
    await poziv(path+'/1/poruke',o,{tekst:'Je li xenon?'});
    const potvrdi=async(ko,id)=>(await poziv(path+'/1/procitano',ko,{id})).data.ok;
    assert.equal(await potvrdi(k,prva.id),false);
    const [zadnja]=await neprocitano(k);
    await poziv(path+'/1/procitano',drugi,{id:zadnja.id},'POST',404);
    assert.equal(await potvrdi(k,zadnja.id),true);
    assert.deepEqual(await neprocitano(k),[]);
    await poziv(path+'/1/poruke',k,{tekst:'Jeste.'});
    const [odgovor]=await neprocitano(o);
    assert.equal(odgovor.posiljalac,'Servis');
    assert.equal(await potvrdi(o,odgovor.id),true);
    assert.deepEqual(await neprocitano(o),[]);
    await poziv(path+'/1/kontakt',k,{});
    assert.ok((await poziv(path,o)).data.telefon);
    assert.ok((await poziv(path+'/izbor',k,{...naruci,naruci:false})).data.predracun);
    await db.query("UPDATE dijelovi SET status='prodan' WHERE id=$1",[dio]);
    await poziv(path+'/izbor',k,naruci,'POST',409);
    await db.query("UPDATE dijelovi SET status='aktivan' WHERE id=$1",[dio]);
    const order=(await poziv(path+'/izbor',k,naruci)).data.narudzbe[0];
    await poziv(path+'/izbor',k,naruci,'POST',409);
    await db.transaction(tx=>promijeniStatus(tx,order,1,'potvrdjena'));
    assert.equal((await db.query('SELECT status FROM dijelovi WHERE id=$1',[dio])).rows[0].status,'prodan');
    assert.equal((await db.query('SELECT count(*)::int n FROM narudzba_stavke WHERE narudzba_id=$1',[order])).rows[0].n,2);
  });
});
