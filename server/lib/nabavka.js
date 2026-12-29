import { q, transakcija } from '../db/index.js';
import { TEZINA, opcije } from './postarina.js';
import { filterModela } from './indeksi-pretrage.js';
import { VIDLJIV } from './zivo.js';
import { cijena, ponuda } from './servis.js';
import { normTip } from './javni-tipovi.js';
import { kataloski } from '../../kataloski.mjs';

const centi=n=>Math.round(Number(n)*100);

// Jedan oglas može u korpu samo jednom. Isti uslov važi i za preklapanja naziva.
export function kombinacije(liste,tarife) {
  let najbolja=null, zajedno=null, prekinuto=false;
  const izbor=[], zauzeti=new Set();
  let budzet=50000;
  function pregled(grupe,i,zbir) {
    if (--budzet<0) { prekinuto=true; return; }
    if(i<grupe.length) {
      for(const d of grupe[i]) {
        if (budzet<0) break;
        if(zauzeti.has(d.id)) continue;
        zauzeti.add(d.id);
        izbor.push(d);
        pregled(grupe,i+1,zbir+centi(d.cijena_km));
        izbor.pop();
        zauzeti.delete(d.id);
      }
      return;
    }
    const mase=new Map();
    for(const d of izbor) mase.set(d.otpad_id,(mase.get(d.otpad_id)||0)+Number(d.kg));
    let postarina=0;
    for(const [id,kg] of mase) {
      const prva=opcije(tarife.get(id)||[],Math.round(kg*100)/100)[0];
      if(prva?.cijena_km==null) return;
      postarina+=centi(prva.cijena_km);
    }
    const ukupno=zbir+postarina;
    const plan={ids:izbor.map(d=>d.id),ukupno,postarina,broj:mase.size};
    if(!najbolja || ukupno<najbolja.ukupno || (ukupno===najbolja.ukupno && plan.broj<najbolja.broj)) najbolja=plan;
    if(plan.broj===1 && (!zajedno || ukupno<zajedno.ukupno)) zajedno=plan;
  }
  const dostupne=liste.map(l=>l.filter(d=>d.kg>0 && d.cijena_km>0));
  if(dostupne.length && dostupne.every(l=>l.length)) {
    const prodavci=new Set(dostupne[0].map(d=>d.otpad_id));
    for(const id of prodavci) {
      const grupe=dostupne.map(l=>l.filter(d=>d.otpad_id===id));
      if(grupe.every(l=>l.length)) {
        budzet=Math.floor(20000/prodavci.size)+200;
        pregled(grupe,0,0);
      }
    }
    budzet=50000;
    pregled(dostupne,0,0);
  }
  return {najbolja,zajedno,prekinuto};
}

export async function nabavka({vozilo,stavke},korisnik) {
  const p=[stavke.map(s=>s.naziv),korisnik,stavke.map(s=>kataloski(s.naziv))];
  const uslovi=["d.status='aktivan'","d.kolicina>0"];
  filterModela(vozilo,uslovi,p);
  // Jedan prolaz za cijelu listu. Ne šalji galerije, težine ili tuđe ponude.
  const {rows}=await transakcija(async db=>{
    await db.query("SET LOCAL statement_timeout='8s'");
    return db.query(`WITH trazeni AS MATERIALIZED (
    SELECT i::int, ${normTip('naziv')} pojam, ($3::text[])[i] oem
    FROM unnest($1::text[]) WITH ORDINALITY AS s(naziv,i)
  ), imena AS MATERIALIZED (
    SELECT t.id,${normTip('n')} ime FROM javni_tipovi t CROSS JOIN LATERAL unnest(t.nazivi) n
  ), izbor AS MATERIALIZED (
    SELECT t.*,ARRAY(SELECT b.ime FROM imena a JOIN imena b USING(id) WHERE a.ime=t.pojam) sinonimi
    FROM trazeni t
  ), vozila AS MATERIALIZED (
    SELECT d.id,${normTip("coalesce(nullif(d.spec->>'tip_izvora',''),d.naziv)")} tip,
      regexp_split_to_array(${normTip('d.naziv')},'[^a-z0-9]+') rijeci
    FROM dijelovi d JOIN otpadi o ON o.id=d.otpad_id AND ${VIDLJIV()}
    LEFT JOIN marke m ON m.id=d.marka_id LEFT JOIN generacije g ON g.id=d.generacija_id
    LEFT JOIN modeli mo ON mo.id=g.model_id WHERE EXISTS (SELECT 1 FROM trazeni WHERE oem='') AND ${uslovi.join(' AND ')}
  ), pogodak AS MATERIALIZED (
    SELECT t.i,v.id FROM vozila v JOIN izbor t ON t.oem='' AND (
      v.tip=t.pojam OR v.tip=ANY(t.sinonimi)
      OR (t.pojam ~ '[a-z0-9]' AND v.rijeci @> regexp_split_to_array(t.pojam,'[^a-z0-9]+'))
    )
    UNION ALL
    SELECT t.i,d.id FROM trazeni t JOIN dijelovi d ON t.oem<>'' AND
      (d.oem_norm=t.oem OR regexp_replace(upper(d.spec->>'drugi_oem'), '[^A-Z0-9]', '', 'g') COLLATE "C"=t.oem)
    JOIN otpadi o ON o.id=d.otpad_id AND ${VIDLJIV()}
    WHERE d.status='aktivan' AND d.kolicina>0
  ), rang AS (
    SELECT x.i,d.id,d.otpad_id,${cijena} iznos,
      count(*) OVER (PARTITION BY x.i)::int broj,
      row_number() OVER (PARTITION BY x.i,d.otpad_id ORDER BY ${cijena} NULLS LAST,d.id DESC) rn
    FROM pogodak x JOIN dijelovi d ON d.id=x.id ${ponuda}
  ), vrh AS (
    SELECT *,row_number() OVER (PARTITION BY i ORDER BY rn,iznos NULLS LAST,id DESC) poz FROM rang WHERE rn<=8
  )
  SELECT r.i,r.broj,r.poz,d.id,d.naziv,d.oem,d.slike[1] slika,r.iznos cijena_km,
    d.otpad_id,o.naziv otpad,o.grad,${TEZINA} kg
    FROM vrh r JOIN dijelovi d ON d.id=r.id JOIN otpadi o ON o.id=d.otpad_id
    WHERE r.poz<=100 OR r.rn=1 ORDER BY r.i,r.iznos NULLS LAST,d.id DESC`,p);
  });
  const liste=stavke.map(()=>[]);
  const prodavci=new Map();
  for(const d of rows) {
    if(Number(d.poz)<=100) liste[d.i-1].push(d);
    if(!prodavci.has(d.otpad_id)) prodavci.set(d.otpad_id,{naziv:d.otpad,izbor:new Set()});
    prodavci.get(d.otpad_id).izbor.add(d.i);
  }
  const tarife=new Map();
  if(prodavci.size) {
    const {rows:sluzbe}=await q(`SELECT s.otpad_id,s.id,json_agg(json_build_object(
      'do_kg',c.do_kg,'cijena_km',c.cijena_km) ORDER BY c.do_kg) razredi
      FROM kurirske_sluzbe s JOIN kurir_cijene c ON c.sluzba_id=s.id
      WHERE s.otpad_id=ANY($1) GROUP BY s.otpad_id,s.id`,[[...prodavci.keys()]]);
    for(const s of sluzbe) {
      if(!tarife.has(s.otpad_id)) tarife.set(s.otpad_id,[]);
      tarife.get(s.otpad_id).push(s);
    }
  }
  const grupe=stavke.flatMap((s,i)=>Array.from({length:Math.min(s.kom,101)},()=>liste[i]));
  const plan=grupe.length<=100 ? kombinacije(grupe,tarife) : {prekinuto:true};
  const ograniceno=plan.prekinuto || liste.some(l=>l.length<l[0]?.broj);
  const primaoci=[...prodavci].map(([id,o])=>({id,naziv:o.naziv,izbor:[...o.izbor]}));
  return {...plan,ograniceno,primaoci,liste:liste.map(l=>l.map(({kg,...d})=>d))};
}
