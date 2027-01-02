import {potpis} from '../lib/tim.js';
import pametna from './pametna.js';
import radionica, { grupniUpit } from './radionica.js';
import { posaljiStranicu } from '../lib/stranica.js';
import { internetId } from '../../internet-id.mjs';
import { postanskiBroj, samoServis, cijena, ponuda, odbij, obradiNarudzbu } from '../lib/servis.js';
// Upiti i narudžbe odobrenih servisa
import { Router } from 'express';
import { q, transakcija } from '../db/index.js';
import { asyncH, int, normOem } from '../lib/util.js';
import { upiti, narudzbe } from '../lib/sigurnost.js';
import { opcionalno, prijavljen } from '../lib/auth.js';
import crypto from 'crypto';
import { izracunaj } from '../lib/postarina.js';
import { VIDLJIV } from '../lib/zivo.js';
import { zabiljezi, tipIzTeksta } from '../lib/potraznja.js';
import { javiTimu, obavijestiOtpad, obavijestiAdmina, poruke, posalji, BOT_IME, ukljucen as tgUkljucen } from '../lib/telegram.js';

const token = () => crypto.randomBytes(12).toString('base64url');

const r = Router();
r.use('/nabavka', pametna);
r.use('/servis/radionica', radionica);

const servis = [prijavljen, samoServis];

function provjeriProdavca(k, otpadId) {
  if (k.uloga === 'otpad' && Number(k.otpad_id) === Number(otpadId))
    odbij('Izaberite dio drugog otpada.', 403);
}
function stavkeZaPregled(stavke) {
  if (!Array.isArray(stavke) || !stavke.length || stavke.length>200 || stavke.some(i=>!Number.isInteger(i)||i<=0||i>2147483647))
    odbij('Izaberite od 1 do 200 dijelova.',400);
  return [...new Set(stavke)];
}

r.post('/servis/cijene',servis,asyncH(async(req,res)=>{
  const ids=stavkeZaPregled(req.body?.stavke);
  const {rows}=await q(`SELECT d.id,d.otpad_id,${cijena} cijena,
    CASE WHEN COALESCE(d.cijena_km,0)<=0 THEN u.vrijedi_do END vrijedi_do,
    u.status='novi' ceka FROM dijelovi d JOIN otpadi o ON d.otpad_id=o.id AND ${VIDLJIV()}
    ${ponuda} WHERE d.id=ANY($1) AND d.kolicina>0 AND d.status='aktivan'`,[ids,req.korisnik.id]);
  res.json(rows);
}));

r.post('/servis/cijena',upiti,servis,asyncH(async(req,res)=>{
  const k=req.korisnik;
  const dioId=int(req.body?.dio_id);
  const rezultat=await transakcija(async db=>{
    const {rows:[d]}=await db.query(`SELECT d.* FROM dijelovi d JOIN otpadi o ON d.otpad_id=o.id AND ${VIDLJIV()}
      WHERE d.id=$1 AND d.kolicina>0 AND d.status='aktivan' FOR UPDATE OF d`,[dioId]);
    if (d) provjeriProdavca(k, d.otpad_id);
    if (!d || d.cijena_km>0) odbij('Osvježite podatke o dijelu.');
    const {rowCount}=await db.query(`SELECT 1 FROM upiti WHERE korisnik_id=$1 AND dio_id=$2 AND otpad_id=$3
      AND za_cijenu AND (status='novi' OR vrijedi_do>now())`,[k.id,d.id,d.otpad_id]);
    if (rowCount) return null;
    const u={ime:[...new Set([k.servis.naziv,k.ime].filter(Boolean))].join(' · '),telefon:k.telefon,email:k.email,poruka:'Tražim cijenu za '+internetId(d.id,d.otpad_id)};
    const {rows:[z]}=await db.query(`INSERT INTO upiti(otpad_id,dio_id,korisnik_id,ime,telefon,email,poruka,za_cijenu)
      VALUES($1,$2,$3,$4,$5,$6,$7,true) RETURNING id`,[d.otpad_id,d.id,k.id,u.ime,u.telefon,u.email,u.poruka]);
    return {d,u,id:z.id};
  });
  if (rezultat) {
    const {d,u,id}=rezultat;
    obavijestiOtpad(d.otpad_id,poruke.upit(u,d),{upit:id}).catch(()=>{});
    zabiljezi(req,{vrsta:'upit',otpad_id:d.otpad_id,dio_id:d.id,marka_id:d.marka_id,generacija_id:d.generacija_id,tip_id:d.tip_id});
  }
  res.json({ok:true});
}));

r.put('/moje-narudzbe/:id/otkazi',servis,asyncH(async(req,res)=>{
  const n=await transakcija(db=>obradiNarudzbu(db,int(req.params.id),int(req.body?.otpad_id),
    {status:'otkazana',razlog:req.body?.razlog},req.korisnik.id,req.body?.prethodni));
  obavijestiOtpad(n.otpad_id,'Kupac je otkazao narudžbu #'+n.id+'. Razlog je u panelu.').catch(()=>{});
  res.json({ok:true});
}));

// Pitanje otpadu o konkretnom dijelu (ili općenito otpadu)
r.post('/upiti', upiti, servis, asyncH(async (req, res) => {
  const { dio_id, otpad_id, ime, telefon, email, poruka } = req.body?.popravka != null ? await grupniUpit(req.korisnik,req.body) : req.body || {};
  if (!ime || !poruka) return res.status(400).json({ greska: 'Unesite ime i poruku.' });
  if (!telefon && !email) return res.status(400).json({ greska: 'Ostavite telefon ili email da vam otpad može odgovoriti.' });
  let otpadId = int(otpad_id);
  if (dio_id) {
    const { rows: [d] } = await q(`SELECT otpad_id FROM dijelovi WHERE id = $1`, [int(dio_id)]);
    if (!d) return res.status(404).json({ greska: 'Dio ne postoji.' });
    otpadId = d.otpad_id;
  }
  provjeriProdavca(req.korisnik, otpadId);
  if (!otpadId) return res.status(400).json({ greska: 'Nije izabran otpad.' });
  const { rows: [u] } = await q(
    `INSERT INTO upiti (otpad_id, dio_id, korisnik_id, ime, telefon, email, poruka, popravka_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [otpadId, int(dio_id), req.korisnik?.id || null, ime, telefon || null, email || null, String(poruka).slice(0, 2000), req.body?.popravka ?? null]
  );
  let dio = null;
  if (dio_id) ({ rows: [dio] } = await q(`SELECT id, naziv, marka_id, generacija_id, kategorija_id, tip_id, oem_norm FROM dijelovi WHERE id = $1`, [int(dio_id)]));
  zabiljezi(req, { vrsta: 'upit', otpad_id: otpadId, dio_id: dio?.id, marka_id: dio?.marka_id, generacija_id: dio?.generacija_id,
    kategorija_id: dio?.kategorija_id, tip_id: dio?.tip_id, oem_norm: dio?.oem_norm });
  obavijestiOtpad(otpadId, poruke.upit({ ime, telefon, email, poruka }, dio),{opsti:u.id});
  res.json({ ok: true, id: u.id });
}));

// Narudžba iz korpe: stavke se razdvoje po otpadu, svaki otpad dobije svoju narudžbu.
r.post('/narudzbe', narudzbe, servis, asyncH(async (req, res) => {
  const { stavke, ime, telefon, email, adresa, grad, nacin, napomena, kuriri } = req.body || {};
  if ([ime,telefon,email,adresa,grad,napomena].some(v=>v!=null && (typeof v!=='string'||v.length>500)))
    odbij('Provjerite podatke za isporuku.',400);
  const ids = stavkeZaPregled(stavke);
  if (!ids.length) return res.status(400).json({ greska: 'Korpa je prazna.' });
  if (!ime?.trim() || !telefon?.trim()) return res.status(400).json({ greska: 'Unesite ime i telefon.' });
  const nacinP = nacin === 'licno' ? 'licno' : 'dostava';
  const broj = nacinP === 'dostava' ? postanskiBroj(req.body.postanski_broj) : null;
  if (nacinP === 'dostava' && !broj) odbij('Unesite poštanski broj za dostavu.',400);
  if (nacinP === 'dostava' && (!adresa?.trim() || !grad?.trim())) return res.status(400).json({ greska: 'Unesite adresu i grad za dostavu.' });

  const rezultat = await transakcija(async (db) => {
    const { rows: dijelovi } = await db.query(
      `SELECT d.id,u.id izvor, CASE WHEN coalesce(d.cijena_km,0)<=0 THEN u.autor END autor, d.naziv, d.oem, ${cijena} cijena_km, d.otpad_id, o.naziv otpad,
              d.marka_id, d.generacija_id, d.kategorija_id, d.tip_id, d.oem_norm
       FROM dijelovi d JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()}
       ${ponuda}
       WHERE d.id = ANY($1) AND d.status = 'aktivan' AND d.kolicina > 0 ORDER BY d.id FOR UPDATE OF d`, [ids,req.korisnik.id]);
    if (dijelovi.length !== ids.length) {
      const nema = ids.filter((id) => !dijelovi.some((d) => d.id === id));
      throw Object.assign(new Error('Neki dijelovi više nisu dostupni. Uklonite ih iz korpe.'), { status: 409, nedostupni: nema });
    }
    for (const d of dijelovi) provjeriProdavca(req.korisnik, d.otpad_id);
    if (new Set(dijelovi.map(d=>d.otpad_id)).size!==1) odbij('Pošaljite svaku korpu zasebno.',400);
    if (dijelovi.some(d=>!(d.cijena_km>0) || Number(req.body.cijene?.[d.id])!==Number(d.cijena_km)))
      odbij('Cijena je promijenjena ili istekla. Provjerite korpu.');
    const poOtpadu = new Map();
    for (const d of dijelovi) {
      if (!poOtpadu.has(d.otpad_id)) poOtpadu.set(d.otpad_id, []);
      poOtpadu.get(d.otpad_id).push(d);
    }
    const postarine = nacinP === 'dostava' ? await izracunaj(ids, db) : [];
    const narudzbe = [];
    for (const [otpadId, lista] of poOtpadu) {
      const ukupno = lista.reduce((s, d) => s + Math.round(Number(d.cijena_km)*100), 0)/100;
      let dostava = 0, kurir = null, poDogovoru = false;
      const p = postarine.find((x) => x.otpad_id === otpadId);
      if (nacinP === 'dostava') {
        if (p?.nepoznato) poDogovoru = true;
        else if (p?.opcije.length) {
          const izbor = p.opcije.find((o) => o.id === int(kuriri?.[otpadId]));
          if (!izbor) odbij('Izabrana pošta više nije dostupna. Osvježite korpu.');
          kurir = izbor.naziv;
          if (izbor.cijena_km === null) poDogovoru = true; else dostava = izbor.cijena_km;
        } else poDogovoru = true;
      }
      if (req.body.dostava !== (poDogovoru ? null : Number(dostava))) odbij('Poštarina se promijenila. Osvježite korpu.');
      const { rows: [n] } = await db.query(
        `INSERT INTO narudzbe (otpad_id, korisnik_id, ime, telefon, email, adresa, grad, nacin, napomena, ukupno_km, dostava_km, token,
           kurir, tezina_kg, dostava_po_dogovoru, primalac, postanski_broj)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
        [otpadId, req.korisnik?.id || null, ime, telefon, email || null, adresa || null, grad || null,
         nacinP, napomena || null, ukupno, dostava, token(), kurir, p && !p.nepoznato ? p.tezina_kg : null, poDogovoru, req.korisnik.servis.naziv, broj]
      );
      const autori=[...new Set(lista.map(d=>d.autor).filter(Boolean))];
      if(autori.length===1&&lista.every(d=>d.autor))await db.query('UPDATE narudzbe SET prodavac_id=$1 WHERE id=$2',[autori[0],n.id]);
      for (const d of lista) {
        await db.query(
          `INSERT INTO narudzba_stavke (narudzba_id, dio_id, naziv, oem, cijena_km,izvor_upita) VALUES ($1,$2,$3,$4,$5,$6)`,
          [n.id, d.id, d.naziv, d.oem, d.cijena_km,d.autor?d.izvor:null]
        );
      }
      narudzbe.push({ id: n.id, otpad_id: otpadId, otpad: lista[0].otpad, ukupno_km: ukupno, dostava_km: dostava, kurir, dostava_po_dogovoru: poDogovoru, token: n.token, _n: n, _stavke: lista });
    }
    return narudzbe;
  });
  for (const n of rezultat) {
    const tekst = poruke.narudzba(n._n, n._stavke);
    obavijestiOtpad(n.otpad_id, tekst.length>3900
      ? 'Nova narudžba #'+n.id+' · '+n._stavke.length+' dijelova. Provjerite stavke u panelu.'
      : tekst,{narudzba:n.id}).catch(()=>{});
    for (const d of n._stavke) zabiljezi(req, { vrsta: 'narudzba', dio_id: d.id, otpad_id: d.otpad_id, marka_id: d.marka_id,
      generacija_id: d.generacija_id, kategorija_id: d.kategorija_id, tip_id: d.tip_id, oem_norm: d.oem_norm });
  }
  res.json({ ok: true, narudzbe: rezultat.map(({ _n, _stavke, ...n }) => n) });
}));

// Stariji klijenti bez parametra stranica očekuju niz.
async function stranicaNaloga(req, res, sql, stariLimit = 100) {
  const broj = Number(req.query.stranica);
  const paginiraj = req.query.stranica !== undefined;
  if (paginiraj && (!Number.isSafeInteger(broj) || broj < 1 || broj > 10000000))
    return res.status(400).json({ greska: 'Neispravna stranica.' });
  const velicina = 10;
  const { rows } = await q(sql + ' LIMIT $2 OFFSET $3', [
    req.korisnik.id, paginiraj ? velicina + 1 : stariLimit, paginiraj ? (broj - 1) * velicina : 0
  ]);
  if (paginiraj) return posaljiStranicu(req,res,rows,velicina);
  res.json(rows);
}

r.get('/moje-narudzbe', prijavljen, asyncH(async (req, res) => {
  await stranicaNaloga(req, res, `
    SELECT n.*, o.naziv otpad, o.telefon otpad_telefon, o.grad otpad_grad, o.viber otpad_viber, o.whatsapp otpad_whatsapp,
      (SELECT ocjena FROM ocjene WHERE narudzba_id = n.id) ocjena,
      (SELECT json_agg(s ORDER BY s.id) FROM narudzba_stavke s WHERE s.narudzba_id = n.id) stavke
    FROM narudzbe n JOIN otpadi o ON o.id = n.otpad_id
    WHERE n.korisnik_id = $1
      ${req.query.period === 'ranije' ? "AND n.kreiran < now() - interval '7 days'" :
        req.query.period === 'novo' ? "AND n.kreiran >= now() - interval '7 days'" : ''}
    ORDER BY n.kreiran DESC, n.id DESC`);
}));

r.get('/moji-upiti', prijavljen, asyncH(async (req, res) => {
  await stranicaNaloga(req, res, `
    SELECT u.*, ${potpis('u.autor')}, o.naziv otpad, o.telefon otpad_telefon, o.grad otpad_grad, o.viber otpad_viber, o.whatsapp otpad_whatsapp, d.naziv dio FROM upiti u
    JOIN otpadi o ON o.id = u.otpad_id LEFT JOIN dijelovi d ON d.id = u.dio_id
    WHERE u.korisnik_id = $1
    ORDER BY u.kreiran DESC, u.id DESC`);
}));

// ---------- Ocjene (link iz narudžbe) ----------

r.get('/ocjena/:token', asyncH(async (req, res) => {
  const { rows: [n] } = await q(`
    SELECT n.id, n.status, n.kreiran, o.naziv otpad, o.slug otpad_slug,
      (SELECT json_agg(s.naziv) FROM narudzba_stavke s WHERE s.narudzba_id = n.id) stavke,
      (SELECT row_to_json(x) FROM (SELECT ocjena, komentar FROM ocjene WHERE narudzba_id = n.id) x) ocjena
    FROM narudzbe n JOIN otpadi o ON o.id = n.otpad_id WHERE n.token = $1`, [req.params.token]);
  if (!n) return res.status(404).json({ greska: 'Narudžba nije pronađena.' });
  res.json(n);
}));

r.post('/ocjena/:token', asyncH(async (req, res) => {
  const ocjena = int(req.body?.ocjena);
  if (!ocjena || ocjena < 1 || ocjena > 5) return res.status(400).json({ greska: 'Izaberite od 1 do 5 zvjezdica.' });
  const { rows: [n] } = await q(`SELECT id, otpad_id, ime, status FROM narudzbe WHERE token = $1`, [req.params.token]);
  if (!n) return res.status(404).json({ greska: 'Narudžba nije pronađena.' });
  if (!['poslana', 'zavrsena'].includes(n.status))
    return res.status(400).json({ greska: 'Ocjenu možete dati kad otpad pošalje ili završi narudžbu.' });
  const komentar = req.body?.komentar ? String(req.body.komentar).slice(0, 1000) : null;
  const { rows: [o] } = await q(
    `INSERT INTO ocjene (otpad_id, narudzba_id, ocjena, komentar, ime) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (narudzba_id) DO UPDATE SET ocjena = EXCLUDED.ocjena, komentar = EXCLUDED.komentar RETURNING *`,
    [n.otpad_id, n.id, ocjena, komentar, String(n.ime).split(' ')[0]]);
  obavijestiOtpad(n.otpad_id, poruke.ocjena(o));
  res.json({ ok: true });
}));

// ---------- Tražim dio ----------

r.post('/zahtjevi', upiti, opcionalno, asyncH(async (req, res) => {
  const b = req.body || {};
  if (!b.naziv || !b.ime) return res.status(400).json({ greska: 'Unesite koji dio tražite i vaše ime.' });
  if (!b.telefon && !b.email) return res.status(400).json({ greska: 'Ostavite telefon ili email da vas otpadi mogu kontaktirati.' });
  const { rows: [z] } = await q(
    `INSERT INTO zahtjevi (token, korisnik_id, ime, telefon, email, naziv, marka_id, generacija_id, godiste, motor, oem, opis, grad)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [token(), req.korisnik?.id || null, String(b.ime).slice(0, 100), b.telefon || null, b.email || null, String(b.naziv).slice(0, 200),
     int(b.marka_id), int(b.generacija_id), int(b.godiste), b.motor || null, b.oem || null,
     b.opis ? String(b.opis).slice(0, 1000) : null, b.grad || null]);
  const tip = await tipIzTeksta(z.naziv).catch(() => null);
  zabiljezi(req, { vrsta: 'zahtjev', marka_id: z.marka_id, generacija_id: z.generacija_id, tip_id: tip?.id,
    kategorija_id: tip?.kategorija_id, oem_norm: z.oem ? normOem(z.oem) : null, tekst: z.naziv });
  // obavijesti otpade (samo odobrene, sa Telegramom)
  const { rows: [v] } = await q(`
    SELECT concat_ws(' ', m.naziv, g.naziv) vozilo FROM (SELECT 1) x
    LEFT JOIN marke m ON m.id = $1 LEFT JOIN generacije g ON g.id = $2`, [z.marka_id, z.generacija_id]);
  const { rows: otpadi } = await q(`SELECT id,telegram_chat_id FROM otpadi o WHERE odobren AND (telegram_chat_id IS NOT NULL OR
    EXISTS(SELECT 1 FROM radnici r WHERE r.otpad=o.id AND r.aktivan AND r.telegram IS NOT NULL AND 'zahtjevi'=ANY(r.prava)))`);
  for(const o of otpadi)void javiTimu(o.id,'zahtjevi',z.id,'Novi zahtjev za dio').catch(()=>{});
  for (const o of otpadi) posalji(o.telegram_chat_id, poruke.zahtjev(z, v.vozilo));
  obavijestiAdmina(poruke.zahtjev(z, v.vozilo));
  res.json({ ok: true, token: z.token, telegram: tgUkljucen() && req.korisnik ? `https://t.me/${BOT_IME()}?start=${z.token}` : null });
}));

// Javna lista otvorenih zahtjeva (bez kontakt podataka kupca)
r.get('/zahtjevi', asyncH(async (_req, res) => {
  const { rows } = await q(`
    SELECT z.id, z.naziv, z.godiste, z.grad, z.kreiran, m.naziv marka, g.naziv generacija, g.od_god, g.do_god,
      (SELECT COUNT(*)::int FROM ponude p WHERE p.zahtjev_id = z.id) broj_ponuda
    FROM zahtjevi z LEFT JOIN marke m ON m.id = z.marka_id LEFT JOIN generacije g ON g.id = z.generacija_id
    WHERE z.status = 'otvoren' AND z.istice > NOW() ORDER BY z.kreiran DESC LIMIT 50`);
  res.json(rows);
}));

// Kupac gleda svoj zahtjev i ponude (preko tajnog linka)
r.get('/zahtjevi/:token', asyncH(async (req, res) => {
  const { rows: [z] } = await q(`
    SELECT z.*, m.naziv marka, g.naziv generacija, g.od_god, g.do_god FROM zahtjevi z
    LEFT JOIN marke m ON m.id = z.marka_id LEFT JOIN generacije g ON g.id = z.generacija_id
    WHERE z.token = $1`, [req.params.token]);
  if (!z) return res.status(404).json({ greska: 'Zahtjev nije pronađen.' });
  const { rows: ponude } = await q(`
    SELECT p.id, ${potpis('p.autor')}, p.cijena_km, p.poruka, p.kreiran, p.dio_id,
      o.naziv otpad, o.slug otpad_slug, o.grad, o.telefon,
      (SELECT ROUND(AVG(ocjena)::numeric, 1) FROM ocjene WHERE otpad_id = o.id) ocjena
    FROM ponude p JOIN otpadi o ON o.id = p.otpad_id WHERE p.zahtjev_id = $1 ORDER BY p.cijena_km NULLS LAST`, [z.id]);
  res.json({ ...z, ponude });
}));

r.put('/zahtjevi/:token', asyncH(async (req, res) => {
  const status = req.body?.status === 'otvoren' ? 'otvoren' : 'zatvoren';
  const { rows: [z] } = await q(`UPDATE zahtjevi SET status = $2 WHERE token = $1 RETURNING id, status`, [req.params.token, status]);
  res.json(z || {});
}));

r.get('/moji-zahtjevi', prijavljen, asyncH(async (req, res) => {
  await stranicaNaloga(req, res, `
    SELECT z.token, z.naziv, z.status, z.kreiran, (SELECT COUNT(*)::int FROM ponude p WHERE p.zahtjev_id = z.id) broj_ponuda
    FROM zahtjevi z WHERE z.korisnik_id = $1
    ORDER BY z.kreiran DESC, z.id DESC`, 50);
}));

export default r;
