import {evidentiraj,potpis,ponudjeno,upozorenje} from '../lib/tim.js';
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { q, transakcija } from '../db/index.js';
import { prijavljen } from '../lib/auth.js';
import { samoServis, odbij, postanskiBroj } from '../lib/servis.js';
import { upiti, izborNabavke, razgovoriNabavke } from '../lib/sigurnost.js';
import {procitajInternetId} from '../../internet-id.mjs';
import {opisDijela,bezKvacica} from '../lib/indeksi-pretrage.js';
import { asyncH,normOem } from '../lib/util.js';
import { VIDLJIV } from '../lib/zivo.js';
import { javiTimu, posalji, BOT_IME, ukljucen } from '../lib/telegram.js';
import { kataloski } from '../../kataloski.mjs';
import { obracunPonude } from '../../pametna.mjs';

const r=Router();
r.use(prijavljen,samoServis,(req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  req.prodavac=req.korisnik.uloga==='otpad';
  next();
});
const broj=(x,min=1,max=2147483647)=>{
  if(!Number.isInteger(x)||x<min||x>max) odbij('Provjerite broj ili iznos.',400);
  return x;
};
const tekst=(v='',max=100)=>{
  if(typeof v!=='string'||v.length>max) odbij('Provjerite dužinu teksta.',400);
  return v.trim();
};
function slika(v){
  if(!v) return null;
  if(typeof v!=='string'||v.length>220000||!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(v))
    odbij('Fotografija je prevelika ili neispravna.',400);
  return v;
}
function kupac(req){ if(req.prodavac) odbij('Samo za servise.',403); }
const id=req=>broj(Number(req.params.id));
const otpad=req=>broj(req.prodavac?req.korisnik.otpad_id:Number(req.params.otpad));
const aktivan="d.status='aktivan' AND d.kolicina>0";
const drugi="regexp_replace(upper(d.spec->>'drugi_oem'), '[^A-Z0-9]', '', 'g') COLLATE \"C\"";
const domen=req=>req.hostname==='bazadelova.com'?'bazadelova.com':'bazadijelova.com';
function javi(req,chat,n,poruka,prodavac,razgovor){
  const put=prodavac?'panel/nabavka?zahtjev=':'moj-nalog?tab=nabavka&amp;zahtjev=';
  if(chat) void posalji(chat,`${poruka} · <a href="https://${domen(req)}/${put}${n}${razgovor?'&amp;razgovor='+razgovor:''}">Nabavka #${n}</a>`);
}

async function pripremi(req){
  kupac(req);
  const {gen,stavke}=req.body||{};
  if(!Array.isArray(stavke)||!stavke.length||stavke.length>20) odbij('Unesite 1 do 20 dijelova.',400);
  const lista=stavke.map(s=>{
    const naziv=tekst(s?.naziv);
    if(!naziv) odbij('Nedostaje naziv dijela.',400);
    return {naziv,oem:kataloski(naziv),stanje:broj(s.stanje??0,0,2),slika:slika(s.slika)};
  });
  const {rows:[g]}=await q(`SELECT concat_ws(' ',m.naziv,g.naziv) naziv FROM generacije g
    JOIN modeli mo ON mo.id=g.model_id JOIN marke m ON m.id=mo.marka_id
    WHERE g.id=$1 AND NOT g.arhivirana`,[broj(gen)]);
  if(!g) odbij('Izaberite generaciju iz kataloga.',400);
  const oem=lista.map(s=>s.oem).filter(Boolean);
  const {rows}=await q(`SELECT o.id,o.telegram_chat_id FROM otpadi o WHERE ${VIDLJIV()} AND (
    ($3 AND EXISTS (SELECT 1 FROM dijelovi d WHERE d.otpad_id=o.id AND d.generacija_id=$1 AND ${aktivan}))
    OR ($3 AND EXISTS (SELECT 1 FROM donori v WHERE v.otpad_id=o.id AND v.katalog_gen=$1
       AND EXISTS (SELECT 1 FROM dijelovi d WHERE d.otpad_id=o.id AND d.donor_id=v.id AND ${aktivan})))
    OR (cardinality($2::text[])>0 AND EXISTS (SELECT 1 FROM dijelovi d WHERE d.otpad_id=o.id AND ${aktivan}
      AND (d.oem_norm=ANY($2) OR ${drugi}=ANY($2))))) ORDER BY o.id`,[gen,oem,lista.some(s=>!s.oem)]);
  return {lista,rows,vozilo:tekst(g.naziv,180)};
}
r.post('/pregled',upiti,asyncH(async(req,res)=>{
  const {rows}=await pripremi(req);
  res.json({broj:rows.length});
}));
r.post('/',upiti,asyncH(async(req,res)=>{
  const {lista,rows,vozilo}=await pripremi(req);
  const b=req.body,k=req.korisnik;
  if(!rows.length||rows.length!==b.broj) odbij('Broj odgovarajućih otpada se promijenio. Ponovite pregled.');
  const rok=new Date(b.rok);
  if(!(rok>Date.now()&&rok-Date.now()<=30*86400000)) odbij('Rok mora biti unutar 30 dana.',400);
  const n=await transakcija(async db=>{
    if(b.popravka && !(await db.query('SELECT id FROM servis_popravke WHERE korisnik_id=$1 AND id=$2',[k.id,broj(b.popravka)])).rows.length)
      odbij('Popravka nije dostupna.',404);
    const {rows:[z]}=await db.query(`INSERT INTO nab_zahtjev(servis,gen,vozilo,stavke,slika,rok,popravka,obavijesti)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[k.id,b.gen,vozilo,JSON.stringify(lista),slika(b.slika),rok,b.popravka||null,
      ['sve','rok'].includes(b.obavijesti)?b.obavijesti:'prva']);
    await db.query('INSERT INTO nab_razgovor(zahtjev,otpad) SELECT $1,unnest($2::int[])',[z.id,rows.map(x=>x.id)]);
    return z.id;
  });
  for(const o of rows)void javiTimu(o.id,'nabavka',n,'Nova nabavka').catch(()=>{});
  rows.forEach(o=>javi(req,o.telegram_chat_id,n,'Novi zahtjev za ponudu',true));
  res.json({id:n});
}));

r.get('/',asyncH(async(req,res)=>{
  const p=req.prodavac,k=req.korisnik;
  const {rows}=await q(`SELECT z.id,z.vozilo,z.rok,jsonb_array_length(z.stavke) dijelova,
    count(*) FILTER(WHERE t.verzija>0)::int ponuda,
    bool_or(t.vidio>0 AND t.vidio<t.verzija) izmjena,
    bool_or(t.verzija>0 AND t.vidio=0) nova,
    bool_or(t.${p?'novo_otpad OR NOT t.otvoren':'novo_servis'}) poruka,
    ${p?"k.servis->>'naziv'":"''"} naziv
    FROM nab_zahtjev z JOIN nab_razgovor t ON t.zahtjev=z.id JOIN korisnici k ON k.id=z.servis
    WHERE ${p?'t.otpad':'z.servis'}=$1 AND z.id<$2 GROUP BY z.id,k.id ORDER BY z.id DESC LIMIT 31`,
    [p?k.otpad_id:k.id,broj(Number(req.query.prije||2147483647))]);
  res.json(rows);
}));

r.post('/telegram',upiti,asyncH(async(req,res)=>{
  kupac(req);
  if(!ukljucen()||!BOT_IME())odbij('Telegram trenutno nije dostupan.',400);
  const kod='nab_'+randomBytes(20).toString('hex');
  await q(`INSERT INTO nab_povezivanje VALUES($1,$2,now()+interval '10 minutes')
    ON CONFLICT(servis) DO UPDATE SET kod=excluded.kod,istice=excluded.istice`,[req.korisnik.id,kod]);
  res.json({url:'https://t.me/'+BOT_IME()+'?start='+kod});
}));

r.get('/novosti',asyncH(async(req,res)=>{
  const {rows:[x]}=await q(req.prodavac?
    `SELECT COUNT(*)::int broj FROM nab_razgovor WHERE otpad=$1 AND (NOT otvoren OR novo_otpad)`:
    `SELECT COUNT(DISTINCT t.zahtjev)::int broj FROM nab_zahtjev z JOIN nab_razgovor t ON z.id=t.zahtjev
      WHERE z.servis=$1 AND (t.novo_servis OR t.verzija>t.vidio)`,
    [req.prodavac?req.korisnik.otpad_id:req.korisnik.id]);
  res.json(x);
}));

// Samo posljednja primljena poruka po nepročitanom razgovoru, bez teksta i fotografija.
r.get('/neprocitano',asyncH(async(req,res)=>{
  const p=req.prodavac;
  const {rows}=await q(`SELECT t.zahtjev,t.otpad,m.id,
    ${p?"k.servis->>'naziv'":"o.naziv"} posiljalac
    FROM nab_razgovor t JOIN nab_zahtjev z ON z.id=t.zahtjev
    ${p?'JOIN korisnici k ON k.id=z.servis':'JOIN otpadi o ON o.id=t.otpad'}
    JOIN LATERAL (SELECT id FROM nab_poruka WHERE zahtjev=t.zahtjev AND otpad=t.otpad
      AND prodavac=$2 ORDER BY id DESC LIMIT 1) m ON true
    WHERE ${p?`t.otpad=$1 AND t.novo_otpad AND ($3::int IS NULL OR NOT EXISTS(
      SELECT 1 FROM zaduzenja a JOIN radnici r ON r.id=a.radnik WHERE a.otpad=t.otpad AND a.vrsta='nabavka'
      AND a.broj=t.zahtjev AND r.aktivan AND 'nabavka'=ANY(r.prava) AND r.zadnje>now()-interval '2 minutes' AND r.id<>$3))`:'z.servis=$1 AND t.novo_servis'}
    ORDER BY m.id DESC LIMIT 30`,[p?req.korisnik.otpad_id:req.korisnik.id,!p,...(p?[req.korisnik.radnik||null]:[])]);
  res.json(rows);
}));

r.get('/:id/stanje',asyncH(async(req,res)=>{
  const {rows}=await q(`SELECT t.otpad,t.verzija,t.novo_servis,t.novo_otpad,t.kontakt,t.narudzba
    FROM nab_zahtjev z JOIN nab_razgovor t ON t.zahtjev=z.id WHERE z.id=$1 AND
    ${req.prodavac?'t.otpad':'z.servis'}=$2`,[id(req),req.prodavac?req.korisnik.otpad_id:req.korisnik.id]);
  res.json(rows);
}));

r.get('/:id',asyncH(async(req,res)=>{
  const p=req.prodavac,k=req.korisnik,n=id(req);
  const {rows:[z]}=await q(`SELECT z.id,z.vozilo,z.gen,(SELECT mo.marka_id FROM generacije g JOIN modeli mo ON mo.id=g.model_id WHERE g.id=z.gen) marka_id,z.rok,z.stavke,z.slika,z.popravka,z.obavijesti,
    k.servis->>'naziv' servis,k.servis->>'grad' grad,
    CASE WHEN t.kontakt THEN k.servis->>'telefon' END telefon
    FROM nab_zahtjev z JOIN korisnici k ON k.id=z.servis JOIN nab_razgovor t ON t.zahtjev=z.id
    WHERE z.id=$1 AND ${p?'t.otpad':'z.servis'}=$2 LIMIT 1`,[n,p?k.otpad_id:k.id]);
  if(!z) odbij('Zahtjev nije dostupan.',404);
  const {rows}=await q(`SELECT t.*,o.naziv,o.grad,o.telefon centrala,${VIDLJIV()} dostupan,
    ${potpis('a.autor')},a.podaci ponuda,v.podaci prethodna,a.vrijeme,a.vrijedi_do
    FROM nab_razgovor t JOIN otpadi o ON o.id=t.otpad
    LEFT JOIN nab_ponuda a ON (a.zahtjev,a.otpad,a.verzija)=(t.zahtjev,t.otpad,t.verzija)
    LEFT JOIN nab_ponuda v ON (v.zahtjev,v.otpad,v.verzija)=(t.zahtjev,t.otpad,t.vidio) AND t.vidio<t.verzija
    WHERE t.zahtjev=$1 AND ($2::int IS NULL OR t.otpad=$2) ORDER BY t.verzija>0 DESC,o.naziv`,[n,p?k.otpad_id:null]);
  const ids=rows.flatMap(t=>t.ponuda?.stavke.map(s=>s?.id).filter(Boolean)||[]);
  const aktivni=new Map((await q(`SELECT d.id,d.otpad_id FROM dijelovi d WHERE d.id=ANY($1::int[]) AND ${aktivan}`,[ids])).rows.map(x=>[x.id,x.otpad_id]));
  for(const t of rows) for(const s of t.ponuda?.stavke||[]) if(s) s.nedostupan=!t.dostupan||!!s.id&&aktivni.get(s.id)!==t.otpad;
  if(p){
    delete z.popravka;
    delete z.obavijesti;
    await q('UPDATE nab_razgovor SET otvoren=true WHERE zahtjev=$1 AND otpad=$2 AND NOT otvoren',[n,k.otpad_id]);
  }
  res.json({...z,razgovori:rows});
}));

async function pristup(db,req){
  const {rows:[t]}=await db.query(`SELECT t.*,z.servis,z.stavke,z.gen,z.rok,z.obavijesti,z.popravka,z.vozilo,
    o.telegram_chat_id prodaja,k.telegram_chat_id kupovina FROM nab_razgovor t JOIN nab_zahtjev z ON z.id=t.zahtjev
    JOIN otpadi o ON o.id=t.otpad JOIN korisnici k ON k.id=z.servis
    WHERE t.zahtjev=$1 AND t.otpad=$2 AND ($3::int IS NULL OR z.servis=$3) FOR UPDATE OF z,t`,
    [id(req),otpad(req),req.prodavac?null:req.korisnik.id]);
  if(!t) odbij('Razgovor nije dostupan.',404);
  return t;
}
// Katalog ponekad mijenja oznaku kod redizajna (npr. Passat B5 3B → 3BG).
// Poredi samo izvedbe unutar istog modela. Ovo nije potvrda kompatibilnosti.
function porodica(generacije,gen){
  const g=generacije.find(x=>x.id===gen);
  if(!g)return [];
  const osnova=x=>x.naziv.toLowerCase().replace(/\s+(?:lci\b|\(?facelift\b|redizajn\b).*$/,'').trim();
  const izvedba=x=>osnova(x)!==x.naziv.toLowerCase();
  return generacije.filter(x=>x.id===gen||((izvedba(x)||izvedba(g))&&
    (osnova(x)===osnova(g)||(g.kod?.trim()&&g.kod===x.kod)))).map(x=>x.id);
}

r.get('/:id/zaliha/:i',asyncH(async(req,res)=>{
  if(!req.prodavac) odbij('Samo za otpade.',403);
  const otpadId=req.korisnik.otpad_id;
  const {rows:[t]}=await q(`SELECT z.gen,z.servis,z.stavke->$3::int->>'naziv' naziv,z.stavke->$3::int->>'oem' oem
    FROM nab_razgovor t JOIN nab_zahtjev z ON z.id=t.zahtjev
    WHERE t.zahtjev=$1 AND t.otpad=$2`,[id(req),otpadId,broj(Number(req.params.i),0,19)]);
  if(!t?.naziv)odbij('Stavka nije dostupna.',404);
  const pojam=tekst(req.query.q);
  const sve=!!pojam||req.query.sve==='1';
  const stranica=broj(Number(req.query.stranica||1),1,100000);
  const {rows:izvedbe}=await q(`SELECT id,naziv,kod FROM generacije
    WHERE model_id=(SELECT model_id FROM generacije WHERE id=$1) AND (NOT arhivirana OR id=$1)`,[t.gen]);
  const grupa=porodica(izvedbe,t.gen);
  const oznaka=procitajInternetId(pojam);
  const sifra=normOem(pojam.replace(/^OEM[\s:]+/i,''));
  const naziv=t.naziv.split(/\s+/).sort((a,b)=>b.length-a.length)[0];
  const params=[otpadId,t.servis,t.gen,t.oem||'',grupa,(stranica-1)*40];
  const pregled=sve&&!pojam;
  if(!pregled)params.push(naziv);
  const tacan=`($4::text<>'' AND (d.oem_norm=$4 OR ${drugi}=$4))`;
  let uslov=sve?'true':`(d.generacija_id=ANY($5::int[]) OR ${tacan})`;
  let prioritet='';
  if(pojam){
    params.push(pojam,sifra||null,oznaka?.otpadId===otpadId?oznaka.id:null);
    const tacnaSifra=`(d.id=$10 OR lower(d.vanjska_sifra)=lower($8) OR lower(d.spec->>'interna_sifra')=lower($8)
      OR d.oem_norm=$9 OR ${drugi}=$9)`;
    prioritet=`(${tacnaSifra}) DESC NULLS LAST,`;
    const rijeci=pojam.split(/\s+/).slice(0,12).map(rijec=>{
      const p='$'+params.push('%'+rijec.replace(/[!%_]/g,'!$&')+'%');
      return `(${opisDijela} LIKE ${bezKvacica(p+'::text')} ESCAPE '!' OR
        d.vanjska_sifra ILIKE ${p} ESCAPE '!' OR d.spec->>'interna_sifra' ILIKE ${p} ESCAPE '!'
        OR g.naziv ILIKE ${p} ESCAPE '!')`;
    });
    uslov=`(${tacnaSifra} OR d.oem_norm LIKE '%'||$9||'%' OR ${drugi} LIKE '%'||$9||'%' OR (${rijeci.join(' AND ')}))`;
  }
  // Prazan pregled cijele zalihe ide po ID-u bez rangiranja svih artikala.
  const rang=pregled?'':`${prioritet} coalesce(${tacan},false) DESC,
      (strpos(lower(d.naziv),lower($7))>0) DESC,
      (d.generacija_id=$3) DESC NULLS LAST,(d.generacija_id=ANY($5::int[])) DESC NULLS LAST,`;
  const {rows}=await q(`SELECT ${upozorenje('d.id','$2')},d.id,d.naziv,d.oem,d.spec->>'interna_sifra' interna_sifra,
      d.slike[1] slika,d.cijena_km,g.naziv generacija,g.od_god,g.do_god,
      ${tacan} isti_oem,d.generacija_id=ANY($5::int[]) AND d.generacija_id<>$3 srodna
    FROM dijelovi d LEFT JOIN generacije g ON g.id=d.generacija_id
    WHERE d.otpad_id=$1 AND ${aktivan} AND ${uslov}
    ORDER BY ${rang}d.id DESC
    LIMIT 40 OFFSET $6`,params);
  res.json(rows);
}));

const cijena=(x,min=0)=>broj(x,min,99999999);
function provjeri(t,v){
  if(t.narudzba||new Date(t.rok)<=Date.now()) odbij('Ponuda je zaključana ili je rok istekao.');
  if(v!==t.verzija) odbij('Ponuda je izmijenjena. Osvježite pregled.');
}
r.put('/:id/ponuda',upiti,asyncH(async(req,res)=>{
  if(!req.prodavac) odbij('Samo za otpad.',403);
  const b=req.body||{};
  const rezultat=await transakcija(async db=>{
    const t=await pristup(db,req);
    provjeri(t,b.verzija);
    if(!Array.isArray(b.stavke)||b.stavke.length!==t.stavke.length||!b.stavke.some(Boolean)||
      !['komplet','pojedinacno','popust'].includes(b.uslov)) odbij('Provjerite stavke ponude.',400);
    const ids=b.stavke.filter(x=>x?.id).map(x=>broj(x.id));
    const {rows}=await db.query(`SELECT d.id,d.naziv,d.oem,d.slike[1] slika,d.spec->>'interna_sifra' sifra
      FROM dijelovi d WHERE d.otpad_id=$1 AND d.id=ANY($2::int[]) AND ${aktivan} ORDER BY d.id FOR SHARE`,[t.otpad,ids]);
    if(rows.length!==ids.length) odbij('Artikal je nedostupan ili se ponavlja.');
    const stavke=b.stavke.map((s,i)=>{
      if(!s)return null;
      if(typeof s!=='object'||Array.isArray(s))odbij('Neispravna stavka.',400);
      const dio=s.id?rows.find(d=>d.id===s.id):{id:null,naziv:t.stavke[i].naziv,slika:slika(s.slika)};
      return {...dio,...(dio.id&&s.foto?{foto:slika(s.foto)}:{}),cijena:cijena(s.cijena,1),opis:tekst(s.opis,300)};
    });
    const ponuda={stavke,uslov:b.uslov,dostava:cijena(b.dostava),popust:b.uslov==='popust'?cijena(b.popust):0};
    if(!obracunPonude(ponuda,stavke.flatMap((s,i)=>s?[i]:[]))) odbij('Popust je prevelik.',400);
    const par=[t.zahtjev,t.otpad];
    const {rows:[z]}=await db.query(`SELECT EXISTS(SELECT 1 FROM nab_razgovor WHERE zahtjev=$1 AND verzija>0) ranije`,[t.zahtjev]);
    const upis=await db.query(`INSERT INTO nab_ponuda(zahtjev,otpad,verzija,podaci,vrijedi_do)
      SELECT $1,$2,$3::int+1,$4::jsonb,
        greatest(now(),$5::timestamptz)+interval '24 hours'*(SELECT ponuda_dana FROM otpadi WHERE id=$2)
        WHERE NOT EXISTS(SELECT 1 FROM nab_ponuda
      WHERE zahtjev=$1 AND otpad=$2 AND verzija=$3 AND podaci=$4::jsonb) RETURNING verzija,vrijedi_do`,[...par,t.verzija,ponuda,t.rok]);
    if(!upis.rows.length) odbij('Ponuda nije promijenjena.',400);
    const prije=(await db.query('SELECT podaci FROM nab_ponuda WHERE zahtjev=$1 AND otpad=$2 AND verzija=$3',[...par,t.verzija])).rows[0]?.podaci;
    if(req.korisnik.radnik)await db.query('UPDATE nab_ponuda SET autor=$4 WHERE zahtjev=$1 AND otpad=$2 AND verzija=$3',[...par,t.verzija+1,req.korisnik.radnik]);
    await ponudjeno(db,req.korisnik,'nabavka',t.zahtjev,t.servis,stavke.map(s=>s&&({id:s.id,km:s.cijena/100})),upis.rows[0].vrijedi_do);
    const opis=stavke.map((s,i)=>t.stavke[i].naziv+' '+(s?.id||'')+' · '+(prije?.stavke[i]?prije.stavke[i].cijena/100:'—')+' → '+(s?s.cijena/100:'—')).join(', ');
    await evidentiraj(db,req.korisnik,'nabavka',t.zahtjev,'Ponuda',opis+
      ' · Dostava '+(prije?.dostava||0)/100+' → '+ponuda.dostava/100+' · Popust '+(prije?.popust||0)/100+' → '+ponuda.popust/100);
    await db.query('UPDATE nab_razgovor SET verzija=verzija+1 WHERE zahtjev=$1 AND otpad=$2',par);
    return {t,prva:!z.ranije};
  });
  const {t,prva}=rezultat;
  if(t.vidio||t.obavijesti==='sve'||(prva&&t.obavijesti==='prva'))
    javi(req,t.kupovina,t.zahtjev,t.vidio?'Izmijenjena ponuda':'Nova ponuda',false);
  res.json({ok:true});
}));

r.post('/:id/:otpad/vidjeno',asyncH(async(req,res)=>{
  kupac(req);
  const v=broj(req.body?.verzija);
  await transakcija(async db=>{
    const t=await pristup(db,req);
    if(t.verzija!==v) odbij('Stigla je izmjena. Osvježite pregled.');
    await db.query('UPDATE nab_razgovor SET vidio=$3 WHERE zahtjev=$1 AND otpad=$2',[t.zahtjev,t.otpad,v]);
  });
  res.json({ok:true});
}));
r.post('/:id/:otpad/kontakt',asyncH(async(req,res)=>{
  kupac(req);
  await transakcija(async db=>{
    const t=await pristup(db,req);
    await db.query('UPDATE nab_razgovor SET kontakt=true WHERE zahtjev=$1 AND otpad=$2',[t.zahtjev,t.otpad]);
  });
  res.json({ok:true});
}));

r.get('/:id/:otpad/poruke',asyncH(async(req,res)=>{
  const {rows}=await q(`SELECT m.id,${potpis('m.autor')},m.prodavac,m.stavka,m.tekst,m.slika,m.vrijeme
    FROM nab_poruka m JOIN nab_zahtjev z ON z.id=m.zahtjev
    WHERE m.zahtjev=$1 AND m.otpad=$2 AND m.id<$3 AND ($4::int IS NULL OR z.servis=$4)
    ORDER BY m.id DESC LIMIT 20`,[id(req),otpad(req),broj(Number(req.query.prije||2147483647)),req.prodavac?null:req.korisnik.id]);
  if(!rows.length){
    const pravo=await q(`SELECT 1 FROM nab_razgovor t JOIN nab_zahtjev z ON z.id=t.zahtjev
      WHERE t.zahtjev=$1 AND t.otpad=$2 AND ($3::int IS NULL OR z.servis=$3)`,
      [id(req),otpad(req),req.prodavac?null:req.korisnik.id]);
    if(!pravo.rows.length) odbij('Razgovor nije dostupan.',404);
  }
  res.json(rows.reverse());
}));

r.post('/:id/:otpad/procitano',asyncH(async(req,res)=>{
  const p=req.prodavac;
  const poruka=broj(req.body?.id);
  const ok=await transakcija(async db=>{
    // Isti red zaključava i slanje, pa potvrda ne može prebrisati noviju poruku.
    const t=await pristup(db,req);
    const {rowCount}=await db.query(`UPDATE nab_razgovor SET ${p?'novo_otpad':'novo_servis'}=false
      WHERE zahtjev=$1 AND otpad=$2 AND $3=(SELECT id FROM nab_poruka
        WHERE zahtjev=$1 AND otpad=$2 AND prodavac=$4 ORDER BY id DESC LIMIT 1)`,
      [t.zahtjev,t.otpad,poruka,!p]);
    return rowCount===1;
  });
  res.json({ok});
}));
r.post('/:id/:otpad/poruke',razgovoriNabavke,asyncH(async(req,res)=>{
  const b=req.body||{},poruka=tekst(b.tekst,1000),foto=slika(b.slika);
  if(!poruka&&!foto) odbij('Unesite poruku.',400);
  const t=await transakcija(async db=>{
    const t=await pristup(db,req);
    const par=[t.zahtjev,t.otpad];
    await db.query('INSERT INTO nab_poruka(zahtjev,otpad,prodavac,stavka,tekst,slika,autor) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [...par,req.prodavac,b.stavka==null?null:broj(b.stavka,0,t.stavke.length-1),poruka,foto,req.korisnik.radnik||null]);
    if(req.prodavac)await evidentiraj(db,req.korisnik,'nabavka',t.zahtjev,'Poruka',t.vozilo);
    await db.query(`UPDATE nab_razgovor SET ${req.prodavac?'novo_servis':'novo_otpad'}=true
      WHERE zahtjev=$1 AND otpad=$2`,par);
    return t;
  });
  if(!req.prodavac)void javiTimu(t.otpad,'nabavka',t.zahtjev,'Nova privatna poruka').catch(()=>{});
  javi(req,req.prodavac?t.kupovina:t.prodaja,t.zahtjev,'Nova privatna poruka',!req.prodavac,t.otpad);
  res.json({ok:true});
}));

r.post('/:id/izbor',izborNabavke,asyncH(async(req,res)=>{
  kupac(req);
  const k=req.korisnik,s=k.servis,b=req.body||{},n=id(req);
  if(!Array.isArray(b.izbor)||!b.izbor.length||b.izbor.length>20) odbij('Izaberite dijelove.',400);
  const rezultat=await transakcija(async db=>{
    const {rows:[z]}=await db.query('SELECT * FROM nab_zahtjev WHERE id=$1 AND servis=$2 FOR UPDATE',[n,k.id]);
    if(!z) odbij('Zahtjev nije dostupan.',404);
    const {rows}=await db.query(`SELECT t.*,a.autor,a.podaci,a.vrijedi_do,o.telegram_chat_id FROM nab_razgovor t
      JOIN nab_ponuda a USING(zahtjev,otpad,verzija) JOIN otpadi o ON o.id=t.otpad
      WHERE t.zahtjev=$1 AND ${VIDLJIV()} ORDER BY t.otpad FOR UPDATE OF t`,[n]);
    const zauzeto=new Set((await db.query('SELECT unnest(izabrano) i FROM nab_razgovor WHERE zahtjev=$1',[n])).rows.map(x=>x.i));
    const grupe=new Map();
    for(const x of b.izbor){
      const i=broj(x?.i,0,z.stavke.length-1);
      const t=rows.find(t=>t.otpad===x.otpad);
      if(!t||zauzeto.has(i)) odbij('Stavka je nedostupna ili već naručena.');
      provjeri({...t,rok:t.vrijedi_do},x.verzija);
      if(t.vidio!==t.verzija) odbij('Otvorite aktuelnu ponudu prije izbora.');
      zauzeto.add(i);
      if(!grupe.has(t)) grupe.set(t,[]);
      grupe.get(t).push(i);
    }
    const stavke=[],poslano=[];
    let dostava=0,ukupno=0;
    for(const [t,izbor] of grupe){
      const p=obracunPonude(t.podaci,izbor);
      if(!p) odbij('Provjerite izbor i uslove kompleta.');
      const ids=p.stavke.map(x=>x.id).filter(Boolean);
      const dostupni=await db.query(`SELECT d.id FROM dijelovi d WHERE d.otpad_id=$1 AND d.id=ANY($2::int[]) AND ${aktivan} ORDER BY d.id FOR UPDATE`,[t.otpad,ids]);
      if(dostupni.rows.length!==ids.length) odbij('Dio je prodan. Osvježite ponude i izaberite zamjenu.');
      ukupno+=p.ukupno;
      dostava+=p.dostava;
      for(const x of p.stavke) stavke.push({naziv:x.naziv.slice(0,100),kom:1,cijena:(x.neto/100).toFixed(2)});
      if(b.naruci===true){
        if(!s.telefon||!s.adresa||!s.grad||!postanskiBroj(s.postanski_broj)) odbij('Dopunite profil servisa za dostavu.',400);
        const {rows:[a]}=await db.query(`INSERT INTO narudzbe(otpad_id,korisnik_id,ime,telefon,email,adresa,grad,primalac,postanski_broj,ukupno_km,dostava_km,token,napomena)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,[t.otpad,k.id,s.ime,s.telefon,k.email,s.adresa,s.grad,s.naziv,s.postanski_broj,p.roba/100,p.dostava/100,randomBytes(12).toString('base64url'),'Pametna nabavka #'+n]);
        if(t.autor)await db.query('UPDATE narudzbe SET prodavac_id=$1 WHERE id=$2',[t.autor,a.id]);
        for(const x of p.stavke) await db.query(`INSERT INTO narudzba_stavke(narudzba_id,dio_id,naziv,oem,cijena_km,rucna_ponuda)
          VALUES($1,$2,$3,$4,$5,$6)`,[a.id,x.id,x.naziv,x.oem||null,x.neto/100,!x.id]);
        await db.query('UPDATE nab_razgovor SET kontakt=true,narudzba=$3,izabrano=$4 WHERE zahtjev=$1 AND otpad=$2',[n,t.otpad,a.id,izbor]);
        poslano.push({otpad:t.otpad,id:a.id,chat:t.telegram_chat_id});
      }
    }
    if(ukupno!==b.ukupno) odbij('Ukupan iznos je promijenjen.');
    if(poslano.length) return {poslano};
    const {rows:[stara]}=await db.query('SELECT coalesce(karton,id) karton FROM servis_popravke WHERE id=$1 AND korisnik_id=$2',[z.popravka,k.id]);
    const podaci={vozilo:z.vozilo,oznaka:'Nabavka #'+n,stavke,valuta:'KM',dostava:(dostava/100).toFixed(2),km:'',rad:'',ostalo:'',marza:''};
    const {rows:[a]}=await db.query('INSERT INTO servis_popravke(korisnik_id,podaci,karton) VALUES($1,$2,$3) RETURNING id',[k.id,podaci,stara?.karton||null]);
    return {predracun:a.id};
  });
  for(const a of rezultat.poslano||[])void javiTimu(a.otpad,'narudzbe',a.id,'Nova narudžba').catch(()=>{});
  for(const a of rezultat.poslano||[]) javi(req,a.chat,n,'Nova narudžba #'+a.id,true);
  res.json({predracun:rezultat.predracun,narudzbe:rezultat.poslano?.map(a=>a.id)});
}));
export default r;

export function pokreniSazetke(){
  setInterval(async()=>{
    if(!ukljucen())return;
    try{
      const {rows}=await q(`WITH istekli AS (
        UPDATE nab_zahtjev SET sazetak=true WHERE id IN
          (SELECT id FROM nab_zahtjev WHERE NOT sazetak AND obavijesti<>'sve' AND rok<=now()
          ORDER BY rok LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING id,servis,obavijesti)
        SELECT i.id,k.telegram_chat_id, count(*) FILTER(WHERE t.verzija>0)::int broj
        FROM istekli i JOIN korisnici k ON k.id=i.servis JOIN nab_razgovor t ON t.zahtjev=i.id
        WHERE k.telegram_chat_id IS NOT NULL AND k.provjera='odobren' GROUP BY i.id,k.telegram_chat_id`);
      for(const x of rows) await posalji(x.telegram_chat_id,`Rok za ponude je istekao. Ponuda: ${x.broj}. <a href="https://bazadijelova.com/moj-nalog?tab=nabavka&amp;zahtjev=${x.id}">Nabavka #${x.id}</a>`);
    }catch{console.error('Slanje sažetaka nabavke nije uspjelo.');}
  },60000).unref();
}
