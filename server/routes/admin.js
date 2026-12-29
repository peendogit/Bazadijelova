import { snimiProfil } from '../lib/admin-profili.js';
import bcrypt from 'bcryptjs';
import { nadzor, duplikati } from '../lib/nadzor.js';
import { izmijeniKatalog } from '../lib/javni-tipovi.js';
import { Router } from 'express';
import { q, transakcija } from '../db/index.js';
import { asyncH, int } from '../lib/util.js';
import { dnevnik } from '../lib/dnevnik.js';
import { uloga, demoEmail } from '../lib/auth.js';
import { prepoznajTipove } from '../lib/tipovi.js';
import { upitaPoOtpadu, upitiOtpada } from '../lib/upiti-admin.js';
import { izmijeniVozilo, listaMarki, modeliMarke } from '../lib/katalog-admin.js';

const r = Router();
r.use(uloga('admin'), dnevnik);
r.post('/profili/:tip', asyncH(snimiProfil));
r.put('/profili/:tip/:id', asyncH(snimiProfil));

r.get('/poste', asyncH(async (req,res) => {
  res.json((await q('SELECT id,naziv,aktivna FROM katalog_posta ORDER BY naziv')).rows);
}));

r.post('/poste', asyncH(async (req,res) => {
  const naziv = typeof req.body?.naziv === 'string' ? req.body.naziv.trim().replace(/\s+/g,' ') : '';
  if (!/\p{L}/u.test(naziv) || naziv.length > 60)
    return res.status(400).json({greska:'Unesite naziv pošte do 60 znakova.'});
  const {rows} = await q('INSERT INTO katalog_posta(naziv) VALUES ($1) ON CONFLICT DO NOTHING RETURNING *',[naziv]);
  if (!rows.length) return res.status(409).json({greska:'Pošta već postoji na spisku.'});
  res.json(rows[0]);
}));

r.put('/poste/:id', asyncH(async (req,res) => {
  if (typeof req.body?.aktivna !== 'boolean') return res.status(400).json({greska:'Neispravan status.'});
  const {rows} = await q('UPDATE katalog_posta SET aktivna=$2 WHERE id=$1 RETURNING *',[int(req.params.id),req.body.aktivna]);
  if (!rows.length) return res.status(404).json({greska:'Pošta nije pronađena.'});
  res.json(rows[0]);
}));


r.get('/servisi', asyncH(async (_req,res)=>{
  const { rows }=await q(`SELECT id,email,servis,provjera FROM korisnici
    WHERE uloga='kupac' AND servis IS NOT NULL ORDER BY (provjera='ceka') DESC,id DESC`);
  res.set('Cache-Control','private, no-store').json(rows);
}));
r.put('/servisi/:id', asyncH(async (req,res)=>{
  const { provjera, jib }=req.body || {};
  if (!['odobren','odbijen'].includes(provjera)) return res.sendStatus(400);
  const r=await q(`UPDATE korisnici SET provjera=$2 WHERE id=$1 AND uloga='kupac'
    AND servis->>'jib'=$3 AND servis=$4::jsonb`,[int(req.params.id),provjera,jib,req.body.servis]);
  if (!r.rowCount) return res.status(409).json({greska:'Zahtjev je izmijenjen. Osvježite prikaz.'});
  res.json({ok:true});
}));
r.put('/otpadi/:id/kontakt', asyncH(async (req,res)=>{
  const {telefon,viber,whatsapp}=req.body;
  await q('UPDATE otpadi SET telefon=$2,viber=$3,whatsapp=$4 WHERE id=$1',
    [int(req.params.id),telefon||null,viber||null,whatsapp||null]);
  res.json({ok:true});
}));

r.get('/performanse', asyncH(async (_req, res) => {
  res.set('Cache-Control','no-store').json(await nadzor(q));
}));

r.get('/duplikati', asyncH(async (req, res) => {
  const { otpad = '', vrsta = 'sifra', strana = '1' } = req.query;
  if (!['sifra','slika'].includes(vrsta) || (otpad !== '' && !/^[1-9]\d{0,8}$/.test(otpad)) || !/^[1-9]\d{0,6}$/.test(strana))
    return res.status(400).json({ greska: 'Provjerite otpad, kriterij i stranicu.' });
  res.set('Cache-Control','no-store').json(await duplikati(q, otpad ? Number(otpad) : null, vrsta, Number(strana)));
}));

r.get('/dnevnik', asyncH(async (_req, res) => {
  const { rows } = await q(`SELECT d.id, d.vrijeme, d.admin_id, k.ime, d.radnja, d.status
    FROM admin_dnevnik d LEFT JOIN korisnici k ON k.id=d.admin_id ORDER BY d.id DESC LIMIT 100`);
  res.json(rows);
}));

const praviNalog = "k.uloga='otpad' AND lower(trim(k.email)) NOT LIKE '%@demo.ba'";

async function pristupOtpadu(req, res, novi) {
  const { email, lozinka } = req.body || {};
  if (req.korisnik.demoDo) return res.status(403).json({ greska: 'Nije dostupno u demo režimu.' });
  if (typeof email !== 'string' || !email || typeof lozinka !== 'string' ||
      lozinka.trim().length < 8 || Buffer.byteLength(lozinka) > 72)
    return res.status(400).json({ greska: 'Unesite najmanje 8 znakova i najviše 72 bajta.' });

  const adresa = email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(adresa) || demoEmail(adresa))
    return res.status(400).json({ greska:'Unesite stvarnu adresu za prijavu.' });
  const hash = await bcrypt.hash(lozinka, 10);
  if (novi) {
    const snimljen = await transakcija(async db => {
      const {rows:[o]} = await db.query('SELECT id,naziv FROM otpadi WHERE id=$1 FOR UPDATE', [int(req.params.id)]);
      if (!o) return false;
      // Adresa i postojeće veze se nikad ne preuzimaju s drugog naloga.
      const {rowCount} = await db.query(
        `INSERT INTO korisnici(email,lozinka_hash,ime,uloga,otpad_id)
         SELECT $1,$2,$3,'otpad',$4
         WHERE NOT EXISTS (SELECT 1 FROM korisnici k WHERE k.otpad_id=$4 AND ${praviNalog})
           AND NOT EXISTS (SELECT 1 FROM korisnici WHERE lower(trim(email))=$1)
         ON CONFLICT (email) DO NOTHING`, [adresa,hash,o.naziv,o.id]);
      return rowCount === 1;
    });
    if (!snimljen) return res.status(409).json({greska:'Adresa je zauzeta ili otpad već ima nalog. Provjerite naloge u pregledu otpada.'});
    return res.json({ok:true});
  }
  const ok = await transakcija(async db => {
    const { rows: [k] } = await db.query(
      `UPDATE korisnici SET lozinka_hash=$3
       WHERE otpad_id=$1 AND email=$2 AND uloga='otpad' RETURNING id`,
      [int(req.params.id), email, hash]);
    if (!k) return false;
    await db.query('DELETE FROM sesije WHERE korisnik_id=$1', [k.id]);
    return true;
  });
  if (!ok) return res.status(404).json({ greska: 'Nalog nije pronađen za ovaj otpad.' });
  res.json({ ok: true });
}
r.put('/otpadi/:id/lozinka', asyncH((req,res)=>pristupOtpadu(req,res,false)));
r.post('/otpadi/:id/nalog', asyncH((req,res)=>pristupOtpadu(req,res,true)));

r.get('/otpadi', asyncH(async (_req, res) => {
  const { rows } = await q(`
    SELECT o.id, o.naziv, o.slug, o.grad, o.adresa, o.postanski_broj, o.mapa_link, o.opis, o.dostava_info, o.ponuda_dana, o.jib, o.telefon, o.viber, o.whatsapp, o.email, o.odobren, o.ceka_odobrenje, o.kreiran, o.paket, o.paket_do,
      ARRAY(SELECT k.email FROM korisnici k WHERE k.otpad_id=o.id AND ${praviNalog} ORDER BY k.email) nalozi,
      (o.telegram_chat_id IS NOT NULL) telegram, (o.izvor_url IS NOT NULL) povezan_program,
      (SELECT COUNT(*)::int FROM dijelovi d WHERE d.otpad_id = o.id AND d.status = 'aktivan') aktivnih,
      (SELECT MAX(kreiran) FROM uvozi u WHERE u.otpad_id = o.id) zadnji_uvoz, o.stanje_potvrdjeno, o.izvor_greska
    FROM otpadi o ORDER BY o.odobren, o.kreiran DESC`);
  res.json(rows);
}));

r.put('/otpadi/:id', asyncH(async (req, res) => {
  const b = req.body || {};
  const { rows: [o] } = await q(
    `WITH promjena AS (
     UPDATE otpadi SET odobren = COALESCE($2, odobren),
       ceka_odobrenje = CASE WHEN $2::boolean IS NULL THEN ceka_odobrenje ELSE false END, paket = COALESCE($3, paket),
       paket_do = CASE WHEN $4::boolean THEN $5::date ELSE paket_do END
     WHERE id = $1 RETURNING id, naziv, odobren, paket, paket_do
     ), opoziv AS (
       DELETE FROM sesije WHERE $2::boolean IS FALSE AND korisnik_id IN
         (SELECT k.id FROM korisnici k JOIN promjena p ON p.id=k.otpad_id WHERE k.uloga='otpad')
     ) SELECT * FROM promjena`,
    [int(req.params.id), typeof b.odobren === 'boolean' ? b.odobren : null,
     ['besplatno', 'pro'].includes(b.paket) ? b.paket : null, 'paket_do' in b, b.paket_do || null]);
  res.json(o || {});
}));

r.get('/statistika', asyncH(async (_req, res) => {
  const { rows: [s] } = await q(`
    SELECT (SELECT COUNT(*)::int FROM dijelovi WHERE status = 'aktivan') aktivnih,
           (SELECT COUNT(*)::int FROM otpadi WHERE odobren) otpada,
           (SELECT COUNT(*)::int FROM otpadi WHERE ceka_odobrenje) na_cekanju,
           (SELECT COUNT(*)::int FROM korisnici WHERE uloga = 'kupac') kupaca,
           (SELECT COUNT(*)::int FROM narudzbe WHERE kreiran > NOW() - INTERVAL '30 days') narudzbi_30d,
           (SELECT COUNT(*)::int FROM upiti WHERE kreiran > NOW() - INTERVAL '30 days') upita_30d,
           (SELECT COUNT(*)::int FROM zahtjevi WHERE kreiran > NOW() - INTERVAL '30 days') zahtjeva_30d,
           (SELECT COUNT(*)::int FROM otpadi WHERE paket = 'pro' AND (paket_do IS NULL OR paket_do >= CURRENT_DATE)) pro_otpada`);
  res.json(s);
}));

// ---------- Tipovi dijelova (težine za poštarinu) ----------

r.get('/tipovi', asyncH(async (_req, res) => {
  // Jedan prolaz kroz aktivne dijelove za sve težine i dijelove bez tipa.
  const { rows } = await q(`
    WITH broj AS (
      SELECT tip_id, count(*)::int AS ukupno FROM dijelovi
      WHERE status = 'aktivan' GROUP BY tip_id
    )
    SELECT t.*, k.naziv AS kategorija, COALESCE(b.ukupno, 0) AS dijelova,
      COALESCE((SELECT ukupno FROM broj WHERE tip_id IS NULL), 0) AS bez_tipa
    FROM tipovi_dijelova t
    LEFT JOIN broj b ON b.tip_id = t.id
    LEFT JOIN kategorije k ON k.id = t.kategorija_id
    ORDER BY k.redoslijed NULLS LAST, t.naziv`, []);
  res.json({ tipovi: rows, bez_tipa: rows[0]?.bez_tipa ?? 0 });
}));

function poljaTipa(b) {
  const naziv = String(b.naziv || '').trim().slice(0, 80);
  const kg = Number(String(b.tezina_kg ?? '').replace(',', '.'));
  const kljucne = (Array.isArray(b.kljucne) ? b.kljucne : String(b.kljucne || '').split(','))
    .map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 20);
  return { naziv, kg, kljucne, kat: int(b.kategorija_id) };
}

r.post('/tipovi', asyncH(async (req, res) => {
  const t = poljaTipa(req.body || {});
  if (!t.naziv || !(t.kg > 0)) return res.status(400).json({ greska: 'Upišite naziv i težinu veću od 0.' });
  const { rows: [x] } = await q(
    `INSERT INTO tipovi_dijelova (naziv, kategorija_id, tezina_kg, kljucne) VALUES ($1,$2,$3,$4)
     ON CONFLICT (naziv) DO NOTHING RETURNING *`, [t.naziv, t.kat, t.kg, t.kljucne]);
  if (!x) return res.status(409).json({ greska: 'Tip s tim nazivom već postoji.' });
  const prepoznato = await prepoznajTipove();
  res.json({ ...x, prepoznato });
}));

r.put('/tipovi/:id', asyncH(async (req, res) => {
  const t = poljaTipa(req.body || {});
  if (!t.naziv || !(t.kg > 0)) return res.status(400).json({ greska: 'Upišite naziv i težinu veću od 0.' });
  const { rows: [x] } = await q(
    `UPDATE tipovi_dijelova SET naziv = $2, kategorija_id = $3, tezina_kg = $4, kljucne = $5 WHERE id = $1 RETURNING *`,
    [int(req.params.id), t.naziv, t.kat, t.kg, t.kljucne]);
  const prepoznato = await prepoznajTipove();
  res.json({ ...x, prepoznato });
}));

r.delete('/tipovi/:id', asyncH(async (req, res) => {
  await q(`DELETE FROM tipovi_dijelova WHERE id = $1`, [int(req.params.id)]);
  res.json({ ok: true });
}));

// Ponovo prepoznaj tip za sve dijelove (npr. nakon izmjene ključnih riječi)
r.post('/tipovi/prepoznaj', asyncH(async (_req, res) => {
  res.json({ prepoznato: await prepoznajTipove({ sve: true }) });
}));


r.get('/javni-tipovi', asyncH(async (_req, res) => {
  res.json((await q('SELECT id, naziv, nazivi FROM javni_tipovi ORDER BY naziv')).rows);
}));

r.post('/javni-tipovi', asyncH(async (req, res) => {
  await transakcija(db => izmijeniKatalog(db, req.body || {}));
  res.json({ ok: true });
}));

// ---------- Upiti po otpadu: koliko ih stiže i koliko brzo otpad odgovara ----------

r.get('/upiti', asyncH(async (_req, res) => {
  res.json(await upitaPoOtpadu({ query: q }));
}));

r.get('/upiti/:otpadId', asyncH(async (req, res) => {
  res.json(await upitiOtpada({ query: q }, int(req.params.otpadId)));
}));

// ---------- Vozila: marke, modeli i generacije (ručne izmjene seed ne gazi) ----------

r.get('/vozila', asyncH(async (_req, res) => {
  res.json(await listaMarki({ query: q }));
}));

r.get('/vozila/:markaId', asyncH(async (req, res) => {
  res.json(await modeliMarke({ query: q }, int(req.params.markaId)));
}));

r.post('/vozila', asyncH(async (req, res) => {
  res.json(await transakcija((db) => izmijeniVozilo(db, req.body || {})));
}));

export default r;
