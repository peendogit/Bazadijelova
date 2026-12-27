import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { pool } from '../db/index.js';
import auth from '../routes/auth.js';
import admin from '../routes/admin.js';
import kupac from '../routes/kupac.js';
import otpad from '../routes/otpad.js';
import { telegramAkcija } from '../lib/telegram-akcije.js';

test('Odobrenje, privatna ponuda, korpa i jedinstvena obrada narudžbe', async t=>{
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
    ('a@example.org',$1,'admin',null),('o@example.org',$1,'otpad',1)`,[await bcrypt.hash(lozinka,4)]);
  const query=async (sql,p)=>{
    const r=await db.query(sql,p);
    return {...r,rowCount:r.affectedRows||r.rows.length};
  };
  t.mock.method(pool,'query',query);
  t.mock.method(pool,'connect',async()=>({query,release(){}}));
  const app=express().use(express.json()).use('/auth',auth).use('/admin',admin).use('/moj-otpad',otpad).use(kupac)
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
  const a=(await poziv('/auth/prijava','',{email:'a@example.org',lozinka})).cookie;
  const o=(await poziv('/auth/prijava','',{email:'o@example.org',lozinka})).cookie;
  const profil={tip:'servis',naziv:'Servis',ime:'Test',telefon:'123456789',grad:'Grad',adresa:'Ulica',lozinka};
  await poziv('/auth/registracija','',{...profil,email:'x@example.org'},'POST',400);
  async function registruj(i){
    const {data,cookie}=await poziv('/auth/registracija','',{...profil,email:i+'@example.org',jib:'123456789012'+i});
    await poziv('/servis/cijena',cookie,{dio_id:1},'POST',403);
    const {id,servis}=data.korisnik;
    await poziv('/admin/servisi/'+id,a,{servis,jib:servis.jib,provjera:'odobren'},'PUT');
    return cookie;
  }
  const k=await registruj(1), drugi=await registruj(2);
  await poziv('/narudzbe','',{},'POST',401);
  await poziv('/servis/cijena',k,{dio_id:1});
  await poziv('/servis/cijena',k,{dio_id:1});
  const upiti=async()=> (await poziv('/moj-otpad/upiti',o)).data;
  assert.equal((await upiti()).length,1);
  const tg=(chat,akcija,id,tekst)=>db.transaction(tx=>telegramAkcija(tx,chat,akcija,id,tekst));
  await assert.rejects(tg('456','cijena',1,'75'));
  await tg('123','cijena',1,'75,00');
  await poziv('/moj-otpad/upiti/1',o,{cijena:80},'PUT',409);
  const provjeri=async k=>(await poziv('/servis/cijene',k,{stavke:[1]})).data[0];
  assert.equal(Number((await provjeri(k)).cijena),75);
  assert.equal((await provjeri(drugi)).cijena,null);
  const korpa={ime:'Test',telefon:'123',grad:'Grad',adresa:'Ulica',nacin:'dostava',stavke:[1],cijene:{1:75,3:25},dostava:null};
  await poziv('/narudzbe',drugi,korpa,'POST',409);
  await poziv('/narudzbe',k,{...korpa,stavke:[1,3]},'POST',400);
  await db.exec("UPDATE upiti SET vrijedi_do=now()-interval '1 hour'");
  await poziv('/narudzbe',k,korpa,'POST',409);
  await poziv('/servis/cijena',k,{dio_id:1});
  await poziv('/moj-otpad/upiti/2',o,{cijena:75},'PUT');
  const n=(await poziv('/narudzbe',k,korpa)).data.narudzbe[0];
  assert.equal(n.dostava_po_dogovoru,true);
  const put=(tijelo,status=200)=>poziv('/moj-otpad/narudzbe/'+n.id,o,tijelo,'PUT',status);
  await put({status:'otkazana'},400);
  await tg('123','potvrdjena',n.id);
  await put({status:'potvrdjena'},409);
  await put({postarina:12});
  await tg('123','broj',n.id,'ABC');
  const red=(await poziv('/moje-narudzbe',k)).data[0];
  assert.equal(red.status,'poslana');
  assert.equal(red.posiljka,'ABC');
  assert.equal(Number(red.naknadna_dostava),12);
  assert.equal(Number(red.ukupno_km),75);

  await db.exec(`INSERT INTO kurirske_sluzbe(otpad_id,naziv) VALUES(1,'Kurir');
    INSERT INTO kurir_cijene(sluzba_id,do_kg,cijena_km) VALUES(1,2,5),(1,10,12);
    UPDATE dijelovi SET tezina_kg=2 WHERE id=2;
    INSERT INTO dijelovi(otpad_id,naziv,cijena_km,tezina_kg) VALUES(1,'Krilo',15,3);`);
  const paket={...korpa,stavke:[2,4],cijene:{2:100,4:15},kuriri:{1:1},dostava:12};
  await poziv('/narudzbe',k,{...paket,dostava:5},'POST',409);
  const naruci=async()=> (await poziv('/narudzbe',k,paket)).data.narudzbe[0];
  const druga=await naruci();
  assert.equal(Number(druga.dostava_km),12);
  const otkazi='/moje-narudzbe/'+druga.id+'/otkazi';
  await poziv(otkazi,drugi,{otpad_id:1,razlog:'Test'},'PUT',404);
  await poziv(otkazi,k,{otpad_id:1,razlog:'Pogrešan dio'},'PUT');
  const treca=await naruci();
  await tg('123','otkazana',treca.id,'Oštećeno');
  await assert.rejects(tg('123','potvrdjena',treca.id));
  assert.equal((await poziv('/moje-narudzbe',k)).data.find(x=>x.id===treca.id).razlog,'Oštećeno');
});
