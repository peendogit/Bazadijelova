import {Router} from 'express';
import {randomBytes,createHash} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {q,transakcija} from '../db/index.js';
import {uloga,otvoriSesiju,odjavi} from '../lib/auth.js';
import {prijave} from '../lib/sigurnost.js';
import {odbij} from '../lib/servis.js';
import {asyncH} from '../lib/util.js';
import {pravo} from '../lib/tim.js';
import {BOT_IME} from '../lib/telegram.js';

const r=Router();
const kod=()=>randomBytes(24).toString('hex');
const hash=s=>createHash('sha256').update(String(s)).digest('hex');
const terminal=req=>hash(req.headers.cookie?.match(/(?:^|; *)bd_tim=([a-f0-9]{48})(?:;|$)/)?.[1]||'');
const id=x=>Number.isSafeInteger(+x)&&+x>0?+x:odbij('Neispravan izbor.',400);
r.use((req,res,next)=>{res.set('Cache-Control','private,no-store');next();});
r.get('/smjena',asyncH(async(req,res)=>{
  const {rows}=await q(`SELECT r.id,r.ime,r.uloga FROM terminali t JOIN radnici r USING(otpad,vlasnik)
    WHERE t.id=$1 AND t.rok>now() AND r.aktivan AND r.pin IS NOT NULL ORDER BY r.ime`,[terminal(req)]);
  res.json(rows);
}));
r.post('/pin',prijave[0],asyncH(async(req,res)=>{
  if(typeof req.body?.pin!=='string'||!/^\d{4}$/.test(req.body.pin))odbij('Unesite četiri cifre.',400);
  const uredjaj=terminal(req);
  const {rows:[k]}=await q(`SELECT k.*,r.id radnik,r.verzija,r.pin FROM terminali t JOIN radnici r USING(otpad,vlasnik)
    JOIN korisnici k ON k.id=r.vlasnik AND k.otpad_id=r.otpad JOIN otpadi o ON o.id=r.otpad
    WHERE t.id=$1 AND t.rok>now() AND r.id=$2 AND r.aktivan AND k.uloga='otpad' AND o.odobren
      AND (r.blokada IS NULL OR r.blokada<now())`,[uredjaj,id(req.body.id)]);
  if(!k?.pin||!await bcrypt.compare(String(req.body.pin),k.pin)){
    if(k)await q(`UPDATE radnici SET pokusaji=(pokusaji+1)%5,blokada=CASE WHEN pokusaji>=4 THEN now()+interval '15 minutes' ELSE blokada END WHERE id=$1`,[k.radnik]);
    odbij('Pogrešan PIN ili je prijava privremeno zaključana.',401);
  }
  await q('UPDATE radnici SET pokusaji=0,blokada=null WHERE id=$1',[k.radnik]);
  await otvoriSesiju(req,res,{...k,terminal:uredjaj});
  res.json({ok:true});
}));
r.post('/prihvati',prijave,asyncH(async(req,res)=>{
  const {email,lozinka,poziv}=req.body;
  const a=String(email).trim().toLowerCase();
  if(!/^\S+@\S+\.\S+$/.test(a)||a.length>150||typeof lozinka!=='string'||lozinka.length<10||lozinka.length>72)odbij('Unesite email i lozinku od 10 do 72 znaka.',400);
  const {rowCount}=await q(`UPDATE radnici SET email=$1,lozinka=$2,poziv=null,verzija=verzija+1
    WHERE poziv=$3 AND rok>now() AND aktivan AND NOT EXISTS(SELECT 1 FROM korisnici WHERE lower(email)=$1)`,
    [a,await bcrypt.hash(lozinka,12),hash(poziv)]).catch(e=>{if(e.code==='23505')odbij('Email se već koristi.');throw e;});
  if(!rowCount)odbij('Provjerite pozivnicu i email.');
  res.json({ok:true});
}));
r.use(uloga('otpad'),(req,res,next)=>{
  if(!req.korisnik.kupovina)return res.status(403).json({greska:'Otpad nije odobren.'});
  req.o=req.korisnik.otpad_id;
  req.r=req.korisnik.radnik||null;
  next();
});
r.post('/aktivnost',asyncH(async(req,res)=>{
  if(req.r){
    await q('UPDATE sesije SET aktivnost=now() WHERE id=$1',[req.sesija]);
    await q('UPDATE radnici SET zadnje=now() WHERE id=$1',[req.r]);
  }
  res.json({ok:true});
}));
r.post('/telegram',asyncH(async(req,res)=>{
  if(!req.r||!BOT_IME())odbij('Telegram nije dostupan.');
  const c='r'+kod();
  await q("UPDATE radnici SET kod=$1,kod_rok=now()+interval '15 minutes' WHERE id=$2",[c,req.r]);
  res.json({url:'https://t.me/'+BOT_IME()+'?start='+c});
}));
const poslovi=`WITH sve AS (
 SELECT 'upiti' vrsta,u.id broj,coalesce(d.naziv,'Opšti upit') naziv,u.kreiran vrijeme FROM upiti u
 LEFT JOIN dijelovi d ON d.id=u.dio_id WHERE u.otpad_id=$1 AND u.status='novi'
 UNION ALL SELECT 'narudzbe',id,'Narudžba',kreiran FROM narudzbe WHERE otpad_id=$1 AND status NOT IN ('zavrsena','otkazana')
 UNION ALL SELECT 'nabavka',t.zahtjev,z.vozilo,z.rok FROM nab_razgovor t JOIN nab_zahtjev z ON z.id=t.zahtjev
 WHERE t.otpad=$1 AND (t.novo_otpad OR (t.narudzba IS NULL AND z.rok>now()))
 UNION ALL SELECT 'zahtjevi',z.id,z.naziv,z.kreiran FROM zahtjevi z WHERE z.status='otvoren' AND z.istice>now()
) SELECT s.*,a.radnik,r.ime,CASE WHEN a.do_kad>now() THEN p.ime END pise
 FROM sve s LEFT JOIN zaduzenja a ON a.otpad=$1 AND a.vrsta=s.vrsta AND a.broj=s.broj
 LEFT JOIN radnici r ON r.id=a.radnik LEFT JOIN radnici p ON p.id=a.pise`;
r.get('/poslovi',asyncH(async(req,res)=>{
  const {rows}=await q(poslovi+` WHERE s.vrsta=ANY($2) AND ($3::int IS NULL OR a.radnik=$3)
    ORDER BY vrijeme DESC,s.broj DESC,s.vrsta LIMIT 60 OFFSET $4`,
    [req.o,req.korisnik.prava||Object.keys(pravo),req.query.moji?req.r:null,Math.min(100000,Math.max(0,parseInt(req.query.od)||0))]);
  res.json(rows);
}));
r.get('/izbor',asyncH(async(req,res)=>{
  if(!req.korisnik.prava?.includes('raspored'))odbij('Nema pristupa.',403);
  res.json((await q('SELECT id,ime,prava,aktivan FROM radnici WHERE otpad=$1 AND aktivan',[req.o])).rows);
}));
r.post('/pisem',asyncH(async(req,res)=>{
  const {vrsta}=req.body,n=id(req.body.broj);
  if(!req.r||!Object.hasOwn(pravo,vrsta)||!req.korisnik.prava.includes(vrsta))odbij('Nema pristupa.',403);
  if(!(await q(poslovi+' WHERE s.vrsta=$2 AND s.broj=$3',[req.o,vrsta,n])).rowCount)
    return res.json({ok:false});
  await q(`INSERT INTO zaduzenja(otpad,vrsta,broj,pise,do_kad) VALUES($1,$2,$3,$4,now()+interval '30 seconds')
    ON CONFLICT(otpad,vrsta,broj) DO UPDATE SET pise=$4,do_kad=excluded.do_kad
    WHERE zaduzenja.do_kad IS NULL OR zaduzenja.do_kad<now() OR zaduzenja.pise=$4`,[req.o,vrsta,n,req.r]);
  res.json({ok:true});
}));
r.get('/statistika',asyncH(async(req,res)=>{
  const od=({dan:'day',sedmica:'week',mjesec:'month'})[req.query.period]||'month';
  const {rows}=await q(`WITH granica AS (SELECT date_trunc($3::text,now(),'Europe/Sarajevo') od)
    SELECT r.id,r.ime,d.*,n.*,v.* FROM radnici r CROSS JOIN granica g
    CROSS JOIN LATERAL (SELECT count(*) FILTER(WHERE akcija='Odgovor') upiti,
      count(*) FILTER(WHERE akcija='Ponuda') ponude,count(*) FILTER(WHERE akcija='Poruka') poruke,
      count(distinct broj) FILTER(WHERE vrsta='narudzbe') obradjeno,
      round(avg(extract(epoch from u.odgovoreno-u.kreiran)/60)) minuta
      FROM rad_dnevnik l LEFT JOIN upiti u ON l.vrsta='upiti' AND u.id=l.broj AND l.akcija='Odgovor'
      WHERE l.otpad=$1 AND l.radnik=r.id AND l.vrijeme>=g.od) d
    CROSS JOIN LATERAL (SELECT count(distinct id) prodaje,CASE WHEN $2::int IS NULL THEN coalesce(sum(iznos),0) END promet
      FROM (
        SELECT id,ukupno_km iznos FROM narudzbe WHERE otpad_id=$1 AND prodavac_id=r.id AND status IN ('poslana','zavrsena') AND kreiran>=g.od
        UNION ALL SELECT n.id,s.cijena_km FROM upiti u JOIN narudzba_stavke s ON s.izvor_upita=u.id
          JOIN narudzbe n ON n.id=s.narudzba_id WHERE u.otpad_id=$1 AND u.autor=r.id AND n.prodavac_id IS NULL
          AND n.status IN ('poslana','zavrsena') AND n.kreiran>=g.od
      ) racuni) n
    CROSS JOIN LATERAL (
      SELECT count(*) prilike,count(*) FILTER(WHERE prodano) uspjesne FROM (
        SELECT EXISTS(SELECT 1 FROM narudzba_stavke s JOIN narudzbe n ON n.id=s.narudzba_id
          WHERE s.izvor_upita=u.id AND n.status IN ('poslana','zavrsena')) prodano
        FROM upiti u WHERE u.otpad_id=$1 AND u.autor=r.id AND u.za_cijenu AND u.odgovoreno>=g.od
        UNION ALL SELECT bool_or(n.status IN ('poslana','zavrsena') AND a.verzija=t.verzija)
        FROM nab_ponuda a JOIN nab_razgovor t USING(otpad,zahtjev) LEFT JOIN narudzbe n ON n.id=t.narudzba
        WHERE a.otpad=$1 AND a.autor=r.id AND a.vrijeme>=g.od GROUP BY a.zahtjev
      ) ponude
    ) v
    WHERE r.otpad=$1 AND ($2::int IS NULL OR r.id=$2) ORDER BY r.ime`,[req.o,req.r,od]);
  res.json(rows);
}));
r.get('/pisem',asyncH(async(req,res)=>{
  const {rows}=await q(`SELECT a.vrsta,a.broj,r.ime FROM zaduzenja a JOIN radnici r ON r.id=a.pise
    WHERE a.otpad=$1 AND a.do_kad>now() AND a.pise<>$2 AND a.vrsta=ANY($3) AND r.aktivan`,
    [req.o,req.r||0,req.korisnik.prava||Object.keys(pravo)]);
  res.json(rows);
}));
r.get('/zaliha',asyncH(async(req,res)=>{
  const unos=String(req.query.q||'').trim().slice(0,80);
  const {rows}=await q(`SELECT id,naziv,oem,kolicina,spec->>'interna_sifra' sifra FROM dijelovi
    WHERE otpad_id=$1 AND status='aktivan' AND kolicina>0 AND
    ($2='' OR naziv ILIKE '%'||$2||'%' OR oem_norm=nullif(regexp_replace(upper($2),'[^0-9A-Z]','','g'),'') OR spec->>'interna_sifra'=$2)
    AND id<$3 ORDER BY id DESC LIMIT 31`,[req.o,unos,req.query.prije||2147483647]);
  res.json(rows);
}));
r.use((req,res,next)=>{
  if(!req.r)return next();
  if(req.korisnik.prava.includes('raspored')&&req.path==='/prenesi'&&!req.body?.iskljuci)return next();
  return res.status(403).json({greska:'Samo vlasnik.'});
});
r.get('/',asyncH(async(req,res)=>{
  const {rows}=await q(`SELECT r.id,r.ime,r.telefon,r.foto,r.email,r.uloga,r.prava,r.aktivan,r.zadnje,
    r.zadnje>now()-interval '2 minutes' online,r.pin IS NOT NULL pin,o.zakljucavanje
    FROM radnici r JOIN otpadi o ON o.id=r.otpad WHERE otpad=$1 ORDER BY aktivan DESC,r.ime`,[req.o]);
  if(rows.length){
    const {rows:brojevi}=await q(`SELECT radnik,vrsta,count(*)::int broj FROM (${poslovi}) x WHERE radnik IS NOT NULL GROUP BY radnik,vrsta`,[req.o]);
    const mapa=new Map(rows.map(r=>[r.id,Object.assign(r,{upiti:0,nabavka:0,narudzbe:0})]));
    for(const b of brojevi)if(mapa.has(b.radnik))mapa.get(b.radnik)[b.vrsta]=b.broj;
  }
  res.json(rows);
}));
r.post('/uredjaj',asyncH(async(req,res)=>{
  if(req.body.ukini){
    await q('DELETE FROM terminali WHERE otpad=$1',[req.o]);
    return res.json({ok:true});
  }
  const c=kod();
  await q(`INSERT INTO terminali VALUES($1,$2,$3,now()+interval '30 days')`,[hash(c),req.korisnik.id,req.o]);
  res.cookie('bd_tim',c,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',maxAge:2592000000});
  await odjavi(req,res);
}));
r.post('/vrijeme',asyncH(async(req,res)=>{
  await q('UPDATE otpadi SET zakljucavanje=$1 WHERE id=$2',[Math.min(id(req.body.minuta),480),req.o]);
  res.json({ok:true});
}));
r.post('/',asyncH(async(req,res)=>{
  const {ime,uloga,prava,telefon,foto,pin}=req.body;
  if(typeof ime!=='string'||!ime.trim()||ime.length>60||!['Prodaja','Magacin','Voditelj'].includes(uloga)||!Array.isArray(prava)||
    !prava.every(x=>Object.hasOwn(pravo,x)||['odluke','zaliha','raspored'].includes(x))||(pin&&typeof pin!=='string')||(pin&&!/^\d{4}$/.test(pin))||(telefon&&!/^[+\d ()-]{5,25}$/.test(telefon))||
    (foto&&(foto.length>30000||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(foto))))odbij('Provjerite podatke radnika.',400);
  const p=[req.o,ime.trim(),uloga,prava,telefon||null,foto||null,pin?await bcrypt.hash(String(pin),12):null];
  const {rows:[rad]}=req.body.id?await q(`UPDATE radnici SET ime=$2,uloga=$3,prava=$4,telefon=$5,foto=$6,
    pin=coalesce($7,pin),verzija=verzija+1 WHERE otpad=$1 AND id=$8 AND aktivan RETURNING id`,[...p,id(req.body.id)]):
    await q('INSERT INTO radnici(otpad,ime,uloga,prava,telefon,foto,pin,vlasnik) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[...p,req.korisnik.id]);
  if(!rad)odbij('Radnik nije dostupan.');
  res.json(rad);
}));
r.post('/poziv',asyncH(async(req,res)=>{
  const c=kod();
  const {rowCount}=await q(`UPDATE radnici SET poziv=$1,rok=now()+interval '24 hours' WHERE id=$2 AND otpad=$3 AND aktivan`,[hash(c),id(req.body.id),req.o]);
  if(!rowCount)odbij('Radnik nije dostupan.');
  res.json({poziv:c});
}));
r.post('/prenesi',asyncH(async(req,res)=>{
  const {vrsta,broj,iskljuci}=req.body;
  const kome=req.body.kome?id(req.body.kome):null;
  await transakcija(async db=>{
    const {rows}=await db.query('SELECT id,prava FROM radnici WHERE otpad=$1 AND aktivan ORDER BY id FOR UPDATE',[req.o]);
    const cilj=rows.find(x=>x.id===kome);
    if(kome&&!cilj)odbij('Izaberite aktivnog radnika.');
    if(iskljuci){
      const stari=rows.find(x=>x.id===id(iskljuci));
      if(!stari||kome===stari.id)odbij('Provjerite izbor.');
      if(cilj&&(await db.query(poslovi+' WHERE a.radnik=$2 AND NOT (s.vrsta=ANY($3)) LIMIT 1',[req.o,stari.id,cilj.prava])).rowCount)odbij('Izaberite radnika sa potrebnim ovlaštenjima.');
      await db.query('UPDATE radnici SET aktivan=false,verzija=verzija+1,telegram=null,kod=null,poziv=null WHERE id=$1',[stari.id]);
      await db.query('UPDATE zaduzenja SET radnik=$3 WHERE otpad=$1 AND radnik=$2',[req.o,stari.id,kome]);
      await db.query('UPDATE zaduzenja SET pise=null,do_kad=null WHERE otpad=$1 AND pise=$2',[req.o,stari.id]);
    }else{
      if(req.r&&!req.korisnik.prava.includes(vrsta))odbij('Nema pristupa.',403);
      if(!(await db.query(poslovi+' WHERE s.vrsta=$2 AND s.broj=$3',[req.o,vrsta,id(broj)])).rowCount)odbij('Posao više nije otvoren.');
      if(!Object.hasOwn(pravo,vrsta)||(cilj&&!cilj.prava.includes(vrsta)))odbij('Provjerite ovlaštenja.');
      await db.query(`INSERT INTO zaduzenja(otpad,vrsta,broj,radnik) VALUES($1,$2,$3,$4)
        ON CONFLICT(otpad,vrsta,broj) DO UPDATE SET radnik=$4,pise=null,do_kad=null`,[req.o,vrsta,id(broj),kome]);
    }
    await db.query(`INSERT INTO rad_dnevnik(otpad,radnik,vrsta,broj,akcija,opis) VALUES($1,$2,$3,$4,$5,$6)`,
      [req.o,req.r,iskljuci?'radnici':vrsta,iskljuci||broj,iskljuci?'Deaktivacija':'Preraspodjela',kome?'Dodijeljeno radniku #'+kome:'Oslobođeno']);
  });
  res.json({ok:true});
}));
r.get('/dnevnik',asyncH(async(req,res)=>{
  const {radnik,datum,akcija,trazi}=req.query;
  const {rows}=await q(`SELECT l.*,r.ime FROM rad_dnevnik l LEFT JOIN radnici r ON r.id=l.radnik
    WHERE l.otpad=$1 AND ($2::int IS NULL OR l.radnik=$2) AND ($3::date IS NULL OR (l.vrijeme AT TIME ZONE 'Europe/Sarajevo')::date=$3)
    AND ($4::text IS NULL OR l.akcija=$4) AND (l.opis ILIKE $5 OR l.broj::text ILIKE $5)
    AND l.id<$6 ORDER BY l.id DESC LIMIT 50`,[req.o,radnik||null,datum||null,akcija||null,'%'+(trazi||'')+'%',req.query.prije||2147483647]);
  res.json(rows);
}));
export default r;
