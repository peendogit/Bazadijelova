import { readFileSync } from 'node:fs';
import { vrste, poljaTocka, mjera } from '../../tockovi.mjs';
import { VIDLJIV } from './zivo.js';
import { slugify } from './util.js';

const lista = JSON.parse(readFileSync(new URL('../db/felne-po-vozilu.json',import.meta.url),'utf8'));
export const vozila = lista.filter(r=>r[8]).map(([marka,model,naziv,kod,od,kraj,raspored,centar])=>({
  id:slugify(marka+' '+model+' '+naziv+' '+od),marka,model,naziv,kod,od,kraj,raspored,centar:Number(centar)
}));
const izvor = () => `FROM dijelovi d WHERE d.otpad_id = ANY(ARRAY(SELECT o.id FROM otpadi o WHERE ${VIDLJIV()}))
  AND d.status='aktivan' AND d.kolicina>0 AND d.spec ? 'tocak' AND d.spec->>'tocak'=$1`;

export async function opcije(db,vrsta) {
  const polja=poljaTocka(vrsta);
  const {rows:[rez]}=await db.query(`SELECT ${polja.map(k=>
    `array_agg(DISTINCT d.spec->>'${k}') FILTER (WHERE d.spec->>'${k}' IS NOT NULL) AS ${k}`
  ).join(',')} ${izvor()}`,[vrsta]);
  return {vozila:vrsta==='gume'?[]:vozila,polja:rez};
}

export async function ponuda(db,f) {
  const vrsta=f.tocak;
  if (typeof vrsta!=='string' || !Object.hasOwn(vrste,vrsta)) throw Object.assign(new Error('Nepoznata vrsta točka.'),{status:400});
  const p=[vrsta], uslovi=[];
  const strana=Math.min(100000,Math.max(1,parseInt(f.strana,10)||1));
  const poVozilu=vrsta!=='gume' && (f.vozilo || f.proizvodjac);
  let rang='0';
  if (poVozilu) {
    const izbor=vozila.filter(v=>f.vozilo ? v.id===f.vozilo : v.marka===f.proizvodjac);
    if (!izbor.length) return {dijelovi:[],ukupno:0,strana,strana_ukupno:1};
    const mjere=new Map();
    for (const v of izbor) {
      if (!mjere.has(v.raspored)) mjere.set(v.raspored,new Set());
      mjere.get(v.raspored).add(v.centar);
    }
    const parovi=[...mjere].flatMap(([pcd,s])=>[...s].map(cb=>({pcd,cb})));
    p.push(JSON.stringify(parovi));
    // Kao u shopu, razlika do 0,15 mm smatra se istom mjerom.
    const cb="NULLIF(d.spec->>'centar','')::numeric";
    rang=`(SELECT min(CASE WHEN ${cb} IS NULL THEN 3 WHEN abs(${cb}-x.cb)<=0.15 THEN 1
       WHEN ${cb}>x.cb THEN 2 END) FROM jsonb_to_recordset($2::jsonb) x(pcd text,cb numeric)
       WHERE x.pcd=d.spec->>'raspored')`;
  }
  for (const k of poljaTocka(vrsta)) {
    if (!f[k] || (poVozilu && ['raspored','centar'].includes(k))) continue;
    const value=mjera(k,f[k]);
    uslovi.push(`d.spec->>'${k}'=$${p.push(value)}`);
  }
  // Sortiraj samo ključeve. Slike i specifikacije trebaju za najviše 24 reda.
  const smjer = f.sort==='jeftino' ? 'ASC NULLS LAST' : 'DESC';
  const vrijednost = f.sort==='jeftino' ? 'NULLIF(d.cijena_km,0)' : f.sort==='skupo' ? 'd.cijena_km' : 'd.kreiran';
  const sql=`WITH izbor AS (
    SELECT d.id,(d.izdvojen_do>now()) IS TRUE AS izdvojen,${vrijednost} AS vrijednost,${rang} AS rang ${izvor()} ${uslovi.map(x=>' AND '+x).join('')}
  ), pogodak AS MATERIALIZED (SELECT * FROM izbor WHERE rang IS NOT NULL),
  stranica AS MATERIALIZED (SELECT * FROM pogodak ORDER BY rang, izdvojen DESC, vrijednost ${smjer}, id DESC LIMIT 24 OFFSET ${(strana-1)*24})
  SELECT (SELECT count(*)::int FROM pogodak) ukupno, coalesce(json_agg(red),'[]'::json) dijelovi
    FROM (SELECT d.id,d.naziv,d.slike,d.slike[1] slika,d.cijena_km,d.otpad_id,o.naziv otpad,o.grad,
      o.stanje_potvrdjeno,d.spec->>'interna_sifra' interna_sifra,i.rang,
      d.spec->>'centar' centar,d.spec->>'sara' sara,d.spec->>'dot' dot,d.spec->>'komada' komada,
      d.spec->>'sirina_j' sirina_j,d.spec->>'et' et
      FROM stranica i JOIN dijelovi d ON d.id=i.id JOIN otpadi o ON o.id=d.otpad_id
      ORDER BY i.rang,i.izdvojen DESC,i.vrijednost ${smjer},i.id DESC) red`;
  const {rows:[rez]}=await db.query(sql,p);
  return {...rez,strana,strana_ukupno:Math.max(1,Math.ceil(rez.ukupno/24))};
}

// Šifre su odvojene od numeričkih šifri dijelova. Cijena i broj komada pripadaju oglasu.
export function izShopa(w) {
  if (!['rim','tire'].includes(w?.kind) || !Number.isSafeInteger(w.id) || w.id<=0 || !Array.isArray(w.images)) {
    throw new Error('Neispravan zapis točka. Uvoz je prekinut.');
  }
  const guma=w.kind==='tire';
  const tocak=guma?'gume':slugify(w.type).startsWith('rezervni-tocak')?'rezervni':'felne';
  const podaci=guma ? {
    sirina_gume:w.width,profil:w.profile,precnik:w.diameter,marka_gume:w.brand,model_gume:w.model,
    sezona:w.season,sara:w.tread,dot:w.dot,indeks_gume:w.load_index,komada:w.qty,
  } : {vrsta_felne:w.type,promjer:w.diameter,sirina_j:w.width,et:w.et,centar:w.center,raspored:w.bolts};
  const naziv=(guma ? ['Gume',w.width && w.width+(w.profile?'/'+w.profile:''),mjera('precnik',w.diameter),w.brand,w.model,w.season] :
    [w.type||'Felne',w.diameter && w.diameter+'"',mjera('raspored',w.bolts),w.make,w.model]).filter(Boolean).join(' ');
  return {...podaci,tocak,naziv,kategorija:'felge',sifra:'wheel:'+w.kind+':'+w.id,interna_sifra:w.internal,
    slike:w.images.filter(x=>typeof x==='string' && /^https?:\/\//i.test(x)),cijena:w.price||0,kolicina:1,
    opis:[w.damaged && 'Oštećeno',w.screws && 'Šarafi uključeni',w.chrome && 'Hromirane'].filter(Boolean).join('\n')};
}

export function vozilaZaFelnu(spec) {
  if (!spec?.raspored || !['felne','rezervni'].includes(spec.tocak)) return [];
  const cb=Number(spec.centar);
  return vozila.filter(v=>v.raspored===spec.raspored && (!cb || cb+0.15>=v.centar))
    .map(v=>({id:v.id,marka:v.marka,naziv:v.naziv,od:v.od,kraj:v.kraj,
      rang:!cb?3:Math.round((cb-v.centar)*10000)>1500?2:1}));
}
