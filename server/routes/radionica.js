import { Router } from 'express';
import { q } from '../db/index.js';
import { prijavljen } from '../lib/auth.js';
import { samoServis, odbij } from '../lib/servis.js';
import { asyncH } from '../lib/util.js';
import { VIDLJIV } from '../lib/zivo.js';

const r = Router();
r.use(prijavljen, samoServis, (req,res,next) => {
  if (req.korisnik.uloga !== 'kupac') return res.sendStatus(403);
  res.set('Cache-Control','private, no-store');
  next();
});

function broj(n, max=2147483647) {
  if (!Number.isInteger(n) || n<1 || n>max) odbij('Neispravan broj.',400);
  return n;
}
function tekst(v, obavezno=false) {
  if (typeof v !== 'string' || v.length>100 || (obavezno && !v.trim()))
    odbij('Provjerite naziv vozila i dijelova.',400);
  return v.trim();
}
function iznos(v) {
  if (typeof v !== 'string' || !/^(?:\d{1,8}(?:[.,]\d{1,2})?)?$/.test(v))
    odbij('Unesite pozitivan iznos sa najviše dvije decimale ili nulu.',400);
  return v;
}
function popravka({vozilo,oznaka,valuta,rad,ostalo,stavke}={}) {
  if (!['KM','EUR','RSD'].includes(valuta) || !Array.isArray(stavke) || !stavke.length || stavke.length>100)
    odbij('Provjerite valutu i listu dijelova (1–100).',400);
  return {vozilo:tekst(vozilo,true), oznaka:tekst(oznaka), valuta, rad:iznos(rad), ostalo:iznos(ostalo),
    stavke:stavke.map(s=>({naziv:tekst(s?.naziv,true),kom:broj(s.kom,999),cijena:iznos(s.cijena)}))};
}

r.get('/popravke',asyncH(async(req,res)=>{
  const strana=broj(Number(req.query.strana ?? 1));
  const {rows}=await q(`SELECT id,verzija,podaci FROM servis_popravke
    WHERE korisnik_id=$1 ORDER BY id DESC LIMIT 11 OFFSET $2`,[req.korisnik.id,(strana-1)*10]);
  res.json({lista:rows.slice(0,10),jos:rows.length>10});
}));

r.post('/popravke',asyncH(async(req,res)=>{
  const {rows}=await q('INSERT INTO servis_popravke(korisnik_id,podaci) VALUES($1,$2) RETURNING id',
    [req.korisnik.id,popravka(req.body)]);
  res.json(rows[0]);
}));

for (const metoda of ['put','delete']) {
  r[metoda]('/popravke/:id',asyncH(async(req,res)=>{
    const args=[req.korisnik.id,broj(Number(req.params.id)),broj(req.body?.verzija)];
    const izmjena=metoda==='put';
    if (izmjena) args.push(popravka(req.body.podaci));
    const sql=izmjena ? 'UPDATE servis_popravke SET verzija=verzija+1,podaci=$4' : 'DELETE FROM servis_popravke';
    const {rowCount}=await q(sql+' WHERE korisnik_id=$1 AND id=$2 AND verzija=$3',args);
    if (!rowCount) odbij('Popravka je izmijenjena ili uklonjena. Osvježite listu.');
    res.json({ok:true});
  }));
}

r.get('/otpadi',asyncH(async(req,res)=>{
  const {rows}=await q(`SELECT o.id,o.naziv,o.grad,o.slug,f.otpad_id IS NOT NULL AS omiljen,
    COALESCE(${VIDLJIV()},false) AS dostupan FROM otpadi o
    LEFT JOIN servis_omiljeni f ON f.otpad_id=o.id AND f.korisnik_id=$1
    WHERE ${VIDLJIV()} OR f.otpad_id IS NOT NULL ORDER BY omiljen DESC,o.naziv`,[req.korisnik.id]);
  res.json(rows);
}));

r.put('/otpadi/:id',asyncH(async(req,res)=>{
  const args=[req.korisnik.id,broj(Number(req.params.id))];
  if (req.body?.omiljen===true) {
    const {rowCount}=await q(`INSERT INTO servis_omiljeni(korisnik_id,otpad_id)
      SELECT $1,o.id FROM otpadi o WHERE o.id=$2 AND ${VIDLJIV()}
      ON CONFLICT DO NOTHING`,args);
    if (!rowCount) odbij('Otpad je već sačuvan ili nedostupan. Osvježite listu.');
  } else if (req.body?.omiljen===false) {
    await q('DELETE FROM servis_omiljeni WHERE korisnik_id=$1 AND otpad_id=$2',args);
  } else odbij('Neispravan izbor.',400);
  res.json({ok:true});
}));

export default r;

// Samo javni opis vozila i izabrani dijelovi ulaze u poruku.
export async function grupniUpit(k,b) {
  if (k.uloga!=='kupac') odbij('Potreban je servis.',403);
  const {rows:[red]}=await q(`SELECT p.podaci FROM servis_popravke p
    JOIN otpadi o ON o.id=$4 AND ${VIDLJIV()}
    WHERE p.korisnik_id=$1 AND p.id=$2 AND p.verzija=$3`,
    [k.id,broj(b.popravka),broj(b.verzija),broj(b.otpad_id)]);
  if (!red) odbij('Provjerite dostupnost otpada i osvježite popravku.');
  const {vozilo,stavke}=red.podaci;
  if (!Array.isArray(b.izbor) || !b.izbor.length || b.izbor.length>stavke.length ||
      new Set(b.izbor).size!==b.izbor.length) odbij('Provjerite izbor dijelova.',400);
  const lista=b.izbor.map(i=>{
    const s=stavke[broj(i,stavke.length)-1];
    return s.kom+' × '+s.naziv;
  });
  const poruka=['Molim cijene i dostupnost za '+vozilo,...lista].join('\n');
  if (poruka.length>2000) odbij('Izaberite manje dijelova za jedan upit.',400);
  return {otpad_id:b.otpad_id,ime:k.servis.naziv,telefon:k.servis.telefon,email:k.email,poruka};
}
