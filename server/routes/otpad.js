import {evidentiraj,potpis,ponudjeno,upozorenje} from '../lib/tim.js';
import { posaljiStranicu } from '../lib/stranica.js';
import { mapaLink } from "../lib/mapa.js";
import { pregled, izmjena } from '../lib/uparivanje.js';
import { procitajInternetId } from '../../internet-id.mjs';
import { specifikacije } from '../lib/specifikacije.js';
import { postanskiBroj, obradiNarudzbu, odgovori, prijedlog } from '../lib/servis.js';
// Panel otpada: dijelovi, upiti, narudžbe, profil, uvoz zaliha
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { q, transakcija } from '../db/index.js';
import { asyncH, int, normOem } from '../lib/util.js';
import { dnevnik } from '../lib/dnevnik.js';
import { uloga } from '../lib/auth.js';
import { stanjePaketa, POSTAVKE } from '../lib/paket.js';
import { BOT_IME, ukljucen as tgUkljucen, noviKod, posalji, poruke, obavijestiOtpad } from '../lib/telegram.js';
import { sinhronizujUPozadini, uToku } from '../lib/izvor.js';
import { cjenovnik, TEZINA } from '../lib/postarina.js';
import { ucitajTipove, nadjiTip } from '../lib/tipovi.js';
import { ZIVO_SATI, SAMO_ZIVI } from '../lib/zivo.js';

const r = Router();
r.use(uloga('otpad', 'admin'), dnevnik);

// Admin može raditi u ime otpada preko ?otpad=ID
const otpadId = (req) => (req.korisnik.uloga === 'admin' ? int(req.query.otpad) : req.korisnik.otpad_id);
r.use((req, res, next) => (otpadId(req) ? next() : res.status(400).json({ greska: 'Nije izabran otpad.' })));

r.get('/uparivanje', asyncH(async (req,res) => {
  res.json(await pregled({query:q},otpadId(req),req.query.izvor));
}));
r.post('/uparivanje', asyncH(async (req,res) => {
  res.json(await transakcija(db => izmjena(db,otpadId(req),req.korisnik.id,req.body || {})));
}));

export const UPLOADS = process.env.UPLOADS_DIR || path.resolve('uploads');
fs.mkdirSync(UPLOADS, { recursive: true });

const slikeUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS,
    // Ekstenzija se uzima iz vrste slike, nikad iz imena fajla (da se ne može poslati .html ili .svg)
    filename: (_req, f, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${{ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[f.mimetype] || 'jpg'}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
  fileFilter: (_req, f, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(f.mimetype)),
});

// ---------- Profil ----------

r.get('/profil', asyncH(async (req, res) => {
  if(req.korisnik.radnik)return res.json((await q('SELECT naziv,slug,odobren FROM otpadi WHERE id=$1',[otpadId(req)])).rows[0]);
  const { rows: [o] } = await q(`SELECT *, EXISTS(SELECT 1 FROM radnici WHERE otpad=$1 AND aktivan) tim FROM otpadi WHERE id = $1`, [otpadId(req)]);
  const { rows: [s] } = await q(`
    SELECT COUNT(*) FILTER (WHERE status = 'aktivan')::int aktivnih,
           COUNT(*) FILTER (WHERE status = 'prodan')::int prodanih,
           (SELECT COUNT(*)::int FROM upiti WHERE otpad_id = $1 AND status = 'novi') novih_upita,
           (SELECT COUNT(*)::int FROM narudzbe WHERE otpad_id = $1 AND status = 'nova') novih_narudzbi
    FROM dijelovi WHERE otpad_id = $1`, [otpadId(req)]);
  const paket = await stanjePaketa(otpadId(req));
  const { izvor_kljuc, telegram_kod, rezervacija_url, ...ostalo } = o;
  res.json({
    ...ostalo, statistika: s,
    paket: { ...paket, slobodno: paket.slobodno === Infinity ? null : paket.slobodno, ...POSTAVKE() },
    telegram: { ukljucen: tgUkljucen(), povezan: !!o.telegram_chat_id, bot: BOT_IME() },
    izvor: { povezan: !!(o.izvor_url && izvor_kljuc), url: o.izvor_url, zadnje: o.izvor_zadnje, greska: o.izvor_greska },
    zivo: { pravilo: SAMO_ZIVI(), sati: ZIVO_SATI(), potvrdjeno: o.stanje_potvrdjeno,
      vidljiv: !SAMO_ZIVI() || (!!o.stanje_potvrdjeno && Date.now() - new Date(o.stanje_potvrdjeno) < ZIVO_SATI() * 3600000) },
  });
}));

// ---------- Cjenovnik brze pošte ----------

r.get('/poste', asyncH(async (req,res) => {
  res.json((await q('SELECT naziv FROM katalog_posta WHERE aktivna ORDER BY naziv')).rows.map(p=>p.naziv));
}));

r.get('/postarina', asyncH(async (req, res) => {
  res.json(await cjenovnik(otpadId(req)));
}));

// Snima cijeli cjenovnik odjednom: [{ naziv, razredi: [{ do_kg, cijena_km }] }]
r.put('/postarina', asyncH(async (req, res) => {
  const lista = Array.isArray(req.body?.sluzbe) ? req.body.sluzbe : null;
  if (!lista) return res.status(400).json({ greska: 'Nedostaje lista pošta.' });
  const broj = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null; };
  const ciste = [];
  for (const [i, s] of lista.entries()) {
    const naziv = String(s.naziv || '').trim();
    const razredi = (s.razredi || []).map((x) => ({ do_kg: broj(x.do_kg), cijena_km: broj(x.cijena_km) }))
      .filter((x) => x.do_kg !== null || x.cijena_km !== null);
    if (!naziv && !razredi.length) continue;
    if (!naziv) return res.status(400).json({ greska: `Izaberite poštu za cjenovnik broj ${i + 1}.` });
    for (const x of razredi) {
      if (x.do_kg === null || x.do_kg <= 0) return res.status(400).json({ greska: `${naziv}: upišite do koliko kg važi svaka cijena.` });
      if (x.cijena_km === null || x.cijena_km < 0) return res.status(400).json({ greska: `${naziv}: upišite cijenu za razred do ${x.do_kg} kg.` });
    }
    razredi.sort((a, b) => a.do_kg - b.do_kg);
    for (let j = 1; j < razredi.length; j++)
      if (razredi[j].do_kg === razredi[j - 1].do_kg) return res.status(400).json({ greska: `${naziv}: razred do ${razredi[j].do_kg} kg je upisan dva puta.` });
    ciste.push({ naziv, razredi });
  }
  await transakcija(async (db) => {
    // Zadržati ranije tarife samo na otpadu kojem pripadaju.
    const {rows} = await db.query(`SELECT naziv FROM katalog_posta WHERE aktivna
      UNION SELECT naziv FROM kurirske_sluzbe WHERE otpad_id=$1`, [otpadId(req)]);
    const dostupne = new Set(rows.map(p => p.naziv));
    for (const s of ciste) {
      if (!dostupne.delete(s.naziv))
        throw Object.assign(new Error('Izaberite dostupnu poštu sa spiska samo jednom.'), {status:400});
    }
    await db.query(`DELETE FROM kurirske_sluzbe WHERE otpad_id = $1`, [otpadId(req)]);
    for (const [i, s] of ciste.entries()) {
      const { rows: [k] } = await db.query(
        `INSERT INTO kurirske_sluzbe (otpad_id, naziv, redoslijed) VALUES ($1,$2,$3) RETURNING id`, [otpadId(req), s.naziv, i]);
      for (const x of s.razredi)
        await db.query(`INSERT INTO kurir_cijene (sluzba_id, do_kg, cijena_km) VALUES ($1,$2,$3)`, [k.id, x.do_kg, x.cijena_km]);
    }
  });
  res.json(await cjenovnik(otpadId(req)));
}));

// ---------- Težine tipova dijelova (otpad ih mijenja za sebe) ----------

r.get('/tezine', asyncH(async (req, res) => {
  const { rows } = await q(`
    SELECT t.id, t.naziv, t.kategorija_id, k.naziv kategorija, t.tezina_kg standard_kg, ot.tezina_kg moja_kg,
      (SELECT COUNT(*)::int FROM dijelovi d WHERE d.tip_id = t.id AND d.otpad_id = $1 AND d.status = 'aktivan') dijelova
    FROM tipovi_dijelova t
    LEFT JOIN kategorije k ON k.id = t.kategorija_id
    LEFT JOIN otpad_tezine ot ON ot.tip_id = t.id AND ot.otpad_id = $1
    ORDER BY k.redoslijed NULLS LAST, t.naziv`, [otpadId(req)]);
  const { rows: [{ bez }] } = await q(
    `SELECT COUNT(*)::int bez FROM dijelovi d WHERE d.otpad_id = $1 AND d.status = 'aktivan' AND d.tip_id IS NULL AND d.tezina_kg IS NULL`, [otpadId(req)]);
  res.json({ tipovi: rows, bez_tezine: bez });
}));

// { tezine: { tip_id: kg ili '' (vrati na standardnu) } }
r.put('/tezine', asyncH(async (req, res) => {
  const t = req.body?.tezine;
  if (!t || typeof t !== 'object') return res.status(400).json({ greska: 'Nema izmjena.' });
  const unosi = Object.entries(t).slice(0, 500).map(([id, v]) => [int(id), tezina(v)]).filter(([id]) => id);
  for (const [id, kg] of unosi) if (kg !== null && !(kg > 0)) return res.status(400).json({ greska: 'Težina mora biti veća od 0.' });
  await transakcija(async (db) => {
    for (const [id, kg] of unosi) {
      if (kg === null) await db.query(`DELETE FROM otpad_tezine WHERE otpad_id = $1 AND tip_id = $2`, [otpadId(req), id]);
      else await db.query(
        `INSERT INTO otpad_tezine (otpad_id, tip_id, tezina_kg) VALUES ($1,$2,$3)
         ON CONFLICT (otpad_id, tip_id) DO UPDATE SET tezina_kg = EXCLUDED.tezina_kg`, [otpadId(req), id, kg]);
    }
  });
  res.json({ ok: true, izmijenjeno: unosi.length });
}));

// ---------- Telegram ----------

r.post('/telegram', asyncH(async (req, res) => {
  if (!tgUkljucen()) return res.status(400).json({ greska: 'Telegram bot nije podešen na serveru (TELEGRAM_BOT_TOKEN).' });
  const kod = noviKod();
  await q(`UPDATE otpadi SET telegram_kod = $2 WHERE id = $1`, [otpadId(req), kod]);
  res.json({ link: `https://t.me/${BOT_IME()}?start=${kod}` });
}));

r.post('/telegram/test', asyncH(async (req, res) => {
  const { rows: [o] } = await q(`SELECT telegram_chat_id FROM otpadi WHERE id = $1`, [otpadId(req)]);
  const ok = await posalji(o?.telegram_chat_id, '🔔 Test poruka sa bazadijelova. Obavještenja rade.');
  res.json({ ok });
}));

r.delete('/telegram', asyncH(async (req, res) => {
  await q(`UPDATE otpadi SET telegram_chat_id = NULL WHERE id = $1`, [otpadId(req)]);
  res.json({ ok: true });
}));

// ---------- Povezivanje s programom (shop-api) ----------

r.put('/izvor', asyncH(async (req, res) => {
  const url = String(req.body?.url || '').trim().replace(/\/+$/, '');
  const kljuc = String(req.body?.kljuc || '').trim();
  if (!url) {
    await q(`UPDATE otpadi SET izvor_url = NULL, izvor_kljuc = NULL, izvor_greska = NULL WHERE id = $1`, [otpadId(req)]);
    return res.json({ ok: true });
  }
  if (!/^https?:\/\//.test(url)) return res.status(400).json({ greska: 'Adresa mora počinjati sa http:// ili https://' });
  await q(`UPDATE otpadi SET izvor_url = $2, izvor_kljuc = COALESCE(NULLIF($3, ''), izvor_kljuc), izvor_greska = NULL WHERE id = $1`, [otpadId(req), url, kljuc]);
  sinhronizujUPozadini(otpadId(req));
  res.json({ ok: true, pokrenuto: true });
}));

// Pokreni odmah (u pozadini); napredak se čita sa GET /izvor/stanje
r.post('/izvor/sada', asyncH(async (req, res) => {
  const pokrenuto = sinhronizujUPozadini(otpadId(req));
  res.json({ ok: true, pokrenuto, vec_u_toku: !pokrenuto });
}));

r.get('/izvor/stanje', asyncH(async (req, res) => {
  const id = otpadId(req);
  const { rows: [o] } = await q(`SELECT izvor_zadnje, izvor_greska FROM otpadi WHERE id = $1`, [id]);
  const { rows: [u] } = await q(
    `SELECT novih, azuriranih, prodanih, greske, kreiran FROM uvozi WHERE otpad_id = $1 AND izvor = 'program' ORDER BY id DESC LIMIT 1`, [id]);
  res.json({ u_toku: uToku.get(id) || null, zadnje: o?.izvor_zadnje, greska: o?.izvor_greska, zadnji_uvoz: u || null });
}));

r.get('/potraznja', asyncH(async (req, res) => {
  const dana = [7, 30, 90, 365].includes(int(req.query.dana)) ? int(req.query.dana) : 30;
  const P = `p.kreiran > NOW() - make_interval(days => $2::int)`;
  const par = [otpadId(req), dana];
  const [moji, mojeUkupno, dnevno] = await Promise.all([
    q(`SELECT d.id, d.naziv, d.oem, d.cijena_km, d.status, COALESCE(m.naziv,d.spec->>'marka_izvora') marka, g.naziv generacija,
         g.od_god, g.do_god, d.model_izvora model, d.spec->>'vozilo' vozilo_izvora,
         COUNT(*) FILTER (WHERE p.vrsta = 'pregled')::int pregleda,
         COUNT(*) FILTER (WHERE p.vrsta = 'upit')::int upita,
         COUNT(*) FILTER (WHERE p.vrsta = 'narudzba')::int narudzbi
       FROM potraznja p JOIN dijelovi d ON d.id = p.dio_id
       LEFT JOIN marke m ON m.id = d.marka_id LEFT JOIN generacije g ON g.id = d.generacija_id
       WHERE ${P} AND p.otpad_id = $1 AND d.otpad_id = $1 GROUP BY d.id, m.naziv, g.id ORDER BY pregleda DESC, upita DESC LIMIT 20`, par),
    q(`SELECT COUNT(*) FILTER (WHERE p.vrsta = 'pregled')::int pregleda, COUNT(*) FILTER (WHERE p.vrsta = 'upit')::int upita,
         COUNT(*) FILTER (WHERE p.vrsta = 'narudzba')::int narudzbi
       FROM potraznja p WHERE ${P} AND p.otpad_id = $1`, par),
    q(`SELECT to_char(s.dan, 'YYYY-MM-DD') dan, COALESCE(x.n, 0)::int n
       FROM generate_series(CURRENT_DATE - (LEAST($2::int, 90) - 1), CURRENT_DATE, INTERVAL '1 day') s(dan)
       LEFT JOIN (SELECT p.kreiran::date dan, COUNT(*) n FROM potraznja p
                  WHERE p.otpad_id = $1 AND p.vrsta = 'pregled' AND ${P} GROUP BY 1) x ON x.dan = s.dan::date
       ORDER BY s.dan`, par),
  ]);
  res.json({
    dana,
    moji: { ...mojeUkupno.rows[0], dijelovi: moji.rows, dnevno: dnevno.rows },
  });
}));

r.put('/profil', asyncH(async (req, res) => {
  const b = req.body || {};
  const jib = typeof b.jib === 'string' ? b.jib.trim() : '';
  if (jib && !/^(?:\d{9}|\d{13})$/.test(jib))
    return res.status(400).json({ greska:'Unesite JIB (13 cifara) ili PIB (9 cifara).' });
  const dana = b.ponuda_dana == null ? null : Number(b.ponuda_dana);
  if (dana !== null && (!Number.isInteger(dana) || dana < 1 || dana > 365))
    return res.status(400).json({greska:"Rok ponude mora biti od 1 do 365 dana."});
  const mapa = typeof b.mapa_link === "string" ? b.mapa_link.trim() : "";
  if (mapa && !mapaLink(mapa)) return res.status(400).json({ greska: "Unesite HTTPS link sa Google Maps, Apple Maps ili OpenStreetMap." });
  try {
    const profil = await transakcija(async db => {
      await db.query("SET LOCAL lock_timeout = '5s'");
      const { rows: [o] } = await db.query(
        `UPDATE otpadi SET naziv = COALESCE($2, naziv), grad = $3, adresa = $4, telefon = $5, email = $6,
           mapa_link = COALESCE($7, mapa_link), opis = $8, dostava_info = $9,
           viber=$10, whatsapp=$11, ponuda_dana=COALESCE($12,ponuda_dana), jib=COALESCE($13,jib), postanski_broj=COALESCE($14,postanski_broj)
         WHERE id = $1 RETURNING id`,
        [otpadId(req), b.naziv || null, b.grad || null, b.adresa || null, b.telefon || null, b.email || null,
         b.mapa_link == null ? null : mapaLink(mapa) || "", b.opis || null, b.dostava_info || null,
         b.viber||null,b.whatsapp||null,dana,jib||null,postanskiBroj(b.postanski_broj)]
      );
      return o;
    });
    if (!profil) return res.status(404).json({ greska: 'Profil nije pronađen.' });
    res.json(profil);
  } catch (err) {
    if (err.code !== '55P03') throw err;
    res.status(409).json({ greska: 'Profil je trenutno zauzet. Izmjene nisu snimljene. Pokušajte ponovo za nekoliko sekundi.' });
  }
}));

r.post('/api-kljuc', asyncH(async (req, res) => {
  const kljuc = crypto.randomBytes(24).toString('hex');
  await q(`UPDATE otpadi SET api_kljuc = $2 WHERE id = $1`, [otpadId(req), kljuc]);
  res.json({ api_kljuc: kljuc });
}));

// ---------- Dijelovi ----------

r.get('/dijelovi', asyncH(async (req, res) => {
  const p = [otpadId(req)];
  let gdje = 'd.otpad_id = $1';
  if (req.query.status) { p.push(req.query.status); gdje += ` AND d.status = $${p.length}`; }
  if (req.query.q) {
    p.push(`%${req.query.q}%`); const i = p.length;
    p.push(`%${normOem(req.query.q)}%`);
    const oznaka = procitajInternetId(req.query.q);
    p.push(oznaka && oznaka.otpadId === p[0] ? oznaka.id : null);
    gdje += ` AND (d.naziv ILIKE $${i} OR d.oem_norm LIKE $${i + 1} OR d.vanjska_sifra ILIKE $${i} OR d.spec->>'interna_sifra' ILIKE $${i} OR d.id = $${i + 2})`;
  }
  const strana = Math.max(1, int(req.query.strana, 1));
  const { rows } = await q(`
    SELECT d.*, COALESCE(m.naziv,d.spec->>'marka_izvora') marka, g.naziv generacija, g.od_god, g.do_god, COALESCE(mo.naziv,d.model_izvora) model, k.naziv kategorija, t.naziv tip, ${TEZINA} AS tezina
    FROM dijelovi d LEFT JOIN marke m ON m.id = d.marka_id LEFT JOIN generacije g ON g.id = d.generacija_id
    LEFT JOIN modeli mo ON mo.id = g.model_id LEFT JOIN kategorije k ON k.id = d.kategorija_id
    LEFT JOIN tipovi_dijelova t ON t.id = d.tip_id
    WHERE ${gdje} ORDER BY d.azuriran DESC LIMIT 50 OFFSET ${(strana - 1) * 50}`, p);
  const { rows: [{ ukupno }] } = await q(`SELECT COUNT(*)::int ukupno FROM dijelovi d WHERE ${gdje}`, p);
  res.json({ dijelovi: rows, ukupno, strana });
}));

// Tip dijela: izabran u formi ili prepoznat iz naziva
async function tipZa(b) {
  if (b.tip_id === '' || b.tip_id === null || b.tip_id === undefined) {
    const t = nadjiTip(await ucitajTipove(), b.naziv);
    return t ? t.id : null;
  }
  return int(b.tip_id);
}
const tezina = (v) => (v === '' || v == null || !Number.isFinite(Number(String(v).replace(',', '.'))) ? null : Number(String(v).replace(',', '.')));

function poljaDijela(b) {
  return [
    int(b.marka_id), int(b.generacija_id), int(b.kategorija_id), String(b.naziv || '').trim(),
    b.oem || null, normOem(b.oem) || null, null,
    int(b.km), int(b.godiste), b.motor || null, b.gorivo || null, b.vin_donora || null,
    Number(b.cijena_km) || 0, Math.max(0, int(b.kolicina, 1)),
    Array.isArray(b.slike) ? b.slike.filter((s) => typeof s === 'string').slice(0, 10) : [],
    b.opis || null, b.vanjska_sifra || null,
  ];
}

r.post('/dijelovi', asyncH(async (req, res) => {
  if (req.korisnik.uloga !== 'admin')
    return res.status(403).json({greska:'Novi oglasi otpada dolaze iz programa. Ručna ponuda ostaje privatna.'});
  const v = poljaDijela(req.body || {});
  if (!v[3]) return res.status(400).json({ greska: 'Unesite naziv dijela.' });
  const paket = await stanjePaketa(otpadId(req));
  if (paket.slobodno <= 0)
    return res.status(403).json({ greska: `Besplatni paket dozvoljava ${paket.limit} dijelova u prodaji. Za više pređite na Pro paket.` });
  const { rows: [d] } = await q(
    `INSERT INTO dijelovi (otpad_id, tip_id, tezina_kg, marka_id, generacija_id, kategorija_id, naziv, oem, oem_norm, stanje, km, godiste,
       motor, gorivo, vin_donora, cijena_km, kolicina, slike, opis, vanjska_sifra, spec)
     VALUES ($1,$19,$20,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$21) RETURNING *`,
    [otpadId(req), ...v, await tipZa(req.body || {}), tezina(req.body?.tezina_kg), JSON.stringify(specifikacije(req.body || {}))]
  );
  res.json(d);
}));

r.put('/dijelovi/:id', asyncH(async (req, res) => {
  const b = req.body || {};
  const v = poljaDijela(b);
  if (!v[3]) return res.status(400).json({ greska: 'Unesite naziv dijela.' });
  const status = b.status ?? 'aktivan';
  if (!['aktivan', 'prodan'].includes(status)) return res.status(400).json({ greska: 'Nepoznat status dijela.' });
  const { rows: [d] } = await q(
    `UPDATE dijelovi SET marka_id=$3, generacija_id=$4, kategorija_id=$5, naziv=$6, oem=$7, oem_norm=$8, stanje=COALESCE($9, stanje),
       km=$10, godiste=$11, motor=$12, gorivo=$13, vin_donora=$14, cijena_km=$15, kolicina=$16, slike=$17, opis=$18,
       vanjska_sifra=$19, status=CASE WHEN prodan_na_sajtu THEN 'prodan' ELSE $20 END, tip_id=$21, tezina_kg=$22, spec=$23, azuriran=NOW()
     WHERE id = $1 AND otpad_id = $2 RETURNING *`,
    [int(req.params.id), otpadId(req), ...v, status, await tipZa(b), tezina(b.tezina_kg), JSON.stringify(specifikacije(b))]
  );
  if (!d) return res.status(404).json({ greska: 'Dio nije pronađen.' });
  res.json(d);
}));

r.delete('/dijelovi/:id', asyncH(async (req, res) => {
  await q(`DELETE FROM dijelovi WHERE id = $1 AND otpad_id = $2`, [int(req.params.id), otpadId(req)]);
  res.json({ ok: true });
}));

// Fajl mora stvarno biti slika (prvi bajtovi JPEG/PNG/WEBP), inače se briše
const praviTip = (fajl) => {
  try {
    const b = Buffer.alloc(12); const fd = fs.openSync(fajl, 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
    return (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || b.toString('hex', 0, 8) === '89504e470d0a1a0a'
      || (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP');
  } catch { return false; }
};
r.post('/slike', slikeUpload.array('slike', 10), (req, res) => {
  const lose = (req.files || []).filter((f) => !praviTip(f.path));
  if (lose.length) {
    for (const f of req.files || []) fs.rm(f.path, { force: true }, () => {});
    return res.status(400).json({ greska: 'Dozvoljene su samo slike (JPG, PNG, WEBP).' });
  }
  res.json({ slike: (req.files || []).map((f) => `/uploads/${f.filename}`) });
});

// ---------- Upiti ----------

r.get('/upiti', asyncH(async (req, res) => {
  const paginiraj = req.query.stranica !== undefined;
  const strana = Math.min(1000000, Math.max(1, parseInt(req.query.stranica, 10) || 1));
  const { rows } = await q(`
    SELECT u.*, ${potpis('u.autor')},
      d.naziv dio,
      ${upozorenje('u.dio_id','u.korisnik_id')}, d.oem, CASE WHEN u.za_cijenu AND u.status='novi' THEN ${prijedlog} END prijedlog FROM upiti u LEFT JOIN dijelovi d ON d.id = u.dio_id
    WHERE u.otpad_id = $1 AND ($4::int IS NULL OR u.id=$4) ORDER BY (u.status = 'novi') DESC, (u.status = 'novi' AND u.za_cijenu) DESC, u.kreiran DESC, u.id DESC
    LIMIT $2 OFFSET $3`, [otpadId(req), paginiraj ? 21 : 200, (strana-1)*20,int(req.query.broj)||null]);
  if (paginiraj) return posaljiStranicu(req,res,rows,20);
  res.json(rows);
}));

r.put('/upiti/:id', asyncH(async (req, res) => {
  const n=int(req.params.id),o=otpadId(req),k=req.korisnik;
  const {odgovor,status,cijena}=req.body||{};
  const rezultat=await transakcija(async db=>{
    if(cijena!==undefined)await odgovori(db,n,o,cijena);
    const stanje=['novi','odgovoren','zatvoren'].includes(status)?status:odgovor?'odgovoren':'zatvoren';
    const {rows:[u]}=await db.query(cijena!==undefined?
      'UPDATE upiti SET autor=$3 WHERE id=$1 AND otpad_id=$2 RETURNING *':
      `UPDATE upiti SET autor=$3,odgovor=coalesce($4,odgovor),status=$5,
        odgovoreno=CASE WHEN $5<>'novi' THEN coalesce(odgovoreno,now()) ELSE odgovoreno END
        WHERE id=$1 AND otpad_id=$2 AND NOT za_cijenu AND status='novi' RETURNING *`,
      cijena!==undefined?[n,o,k.radnik||null]:[n,o,k.radnik||null,odgovor||null,stanje]);
    if(!u)throw Object.assign(new Error('Upit je već obrađen ili nedostupan.'),{status:409});
    const dio=u.dio_id?(await db.query('SELECT naziv FROM dijelovi WHERE id=$1',[u.dio_id])).rows[0]:null;
    if(u.ponuda_km)await ponudjeno(db,k,'upiti',n,u.korisnik_id,[{id:u.dio_id,km:u.ponuda_km}],u.vrijedi_do);
    await evidentiraj(db,k,'upiti',n,'Odgovor',[dio?.naziv,u.dio_id,u.status,u.ponuda_km].filter(Boolean).join(' · '));
    return cijena!==undefined?{id:n}:u;
  });
  res.json(rezultat);
}));

// ---------- Narudžbe ----------

r.get('/narudzbe/broj', asyncH(async (req,res) => {
  const { rows: [broj] } = await q(
    `SELECT (SELECT count(*)::int FROM narudzbe WHERE otpad_id=$1 AND status='nova') novih_narudzbi,
            count(*)::int novih_upita, (count(*) FILTER (WHERE za_cijenu))::int novih_za_cijenu
       FROM upiti WHERE otpad_id=$1 AND status='novi'`,
    [otpadId(req)]);
  if(req.korisnik.radnik){
    if(!req.korisnik.prava.includes('upiti'))broj.novih_upita=broj.novih_za_cijenu=0;
    if(!req.korisnik.prava.includes('narudzbe'))broj.novih_narudzbi=0;
  }
  res.set('Cache-Control','private, no-store').json(broj);
}));

r.get('/narudzbe', asyncH(async (req, res) => {
  const pojam = String(req.query.q || '').trim().slice(0, 100);
  const stranica = Math.min(1000000, Math.max(1, parseInt(req.query.stranica, 10) || 1));
  const paginiraj = req.query.izmjene === '1';
  const arhiva = paginiraj && !pojam && req.query.arhiva === '1';
  const starije = "(n.status='poslana' AND n.kreiran < NOW() - interval '7 days')";
  const grupa = !paginiraj || pojam ? '' : arhiva ? 'AND '+starije : 'AND NOT '+starije;
  const uslov = !pojam ? '' : /^#\d+$/.test(pojam) ? 'AND n.id::text = substring($2 from 2)' : `
    AND (n.id::text = $2
      OR strpos(lower(concat_ws(' ', n.ime, COALESCE(n.primalac, kupac.naziv, k.servis->>'naziv'),
          n.grad, n.adresa, n.posiljka)), lower($2)) > 0
      OR ($2 ~ '^[+0-9 ()/-]+$' AND $2 ~ '[0-9]' AND
          strpos(regexp_replace(n.telefon,'[^0-9]','','g'), regexp_replace($2,'[^0-9]','','g')) > 0)
      OR EXISTS (
        SELECT 1 FROM narudzba_stavke st
        LEFT JOIN dijelovi dio ON dio.id=st.dio_id AND dio.otpad_id=n.otpad_id
        WHERE st.narudzba_id=n.id AND strpos(lower(concat_ws(' ', st.naziv, st.oem,
          dio.spec->>'interna_sifra')), lower($2)) > 0
      ))`;
  const { rows } = await q(`
    SELECT n.*, ${potpis("(SELECT l.radnik FROM rad_dnevnik l WHERE l.otpad=n.otpad_id AND l.vrsta='narudzbe' AND l.broj=n.id AND l.akcija='Obrada' ORDER BY l.id DESC LIMIT 1)")}, COALESCE(n.primalac, CASE WHEN k.uloga='otpad' THEN kupac.naziv ELSE k.servis->>'naziv' END) naziv_primaoca, (
      SELECT json_agg(to_jsonb(s) || jsonb_build_object('interna_sifra', d.spec->>'interna_sifra') ORDER BY s.id)
      FROM narudzba_stavke s
      LEFT JOIN dijelovi d ON d.id = s.dio_id AND d.otpad_id = n.otpad_id
      WHERE s.narudzba_id = n.id
    ) stavke
    FROM narudzbe n LEFT JOIN korisnici k ON k.id=n.korisnik_id
    LEFT JOIN otpadi kupac ON kupac.id=k.otpad_id WHERE n.otpad_id = $1
    ${uslov} ${grupa}
    ORDER BY (n.status = 'nova') DESC, n.kreiran DESC, n.id DESC
    ${pojam ? 'LIMIT 21 OFFSET $3' : paginiraj ? 'LIMIT 21 OFFSET $2' : 'LIMIT 200'}`,
    pojam ? [otpadId(req), pojam, (stranica - 1) * 20] : paginiraj ? [otpadId(req),(stranica-1)*20] : [otpadId(req)]);
  if (paginiraj) {
    const broj = !pojam && !arhiva ? (await q(`SELECT count(*)::int AS n FROM narudzbe n
      WHERE n.otpad_id=$1 AND ${starije}`,[otpadId(req)])).rows[0].n : 0;
    return posaljiStranicu(req,res,rows,20,{broj});
  }
  res.set('Cache-Control','private, no-store').json(rows);
}));

// Promjena statusa: potvrđena/poslana/završena → dijelovi prodani; otkazana → dijelovi ponovo aktivni
r.put('/narudzbe/:id', asyncH(async (req, res) => {
  const podaci = req.body || {};
  if(req.korisnik.radnik&&!req.korisnik.prava.includes('odluke')&&
      (!['poslana','broj'].includes(podaci.status)||podaci.postarina!==undefined))
    return res.status(403).json({greska:'Dozvoljena je samo priprema i slanje.'});
  const n = await transakcija(async db => {
    const prije=(await db.query('SELECT status, dostava_km FROM narudzbe WHERE id=$1 AND otpad_id=$2 FOR UPDATE',[int(req.params.id),otpadId(req)])).rows[0];
    const red=await obradiNarudzbu(db, int(req.params.id), otpadId(req), podaci, null, podaci.prethodni);
    const artikli=(await db.query('SELECT naziv,dio_id FROM narudzba_stavke WHERE narudzba_id=$1',[red.id])).rows.map(x=>x.naziv+' '+(x.dio_id||'')).join(', ');
    await evidentiraj(db,req.korisnik,'narudzbe',red.id,'Obrada',artikli+' · '+prije.status+' → '+red.status+' · Dostava '+prije.dostava_km+' → '+(podaci.postarina??prije.dostava_km));
    return red;
  });
  if (n.status === 'potvrdjena' && podaci.postarina === undefined)
    obavijestiOtpad(n.otpad_id, 'Narudžba #'+n.id+' je potvrđena u panelu.', {poslati:n.id}).catch(()=>{});
  res.json(n);
}));

// ---------- Zahtjevi kupaca ("Tražim dio") ----------

r.get('/zahtjevi', asyncH(async (req, res) => {
  const { rows } = await q(`
    SELECT ${potpis('p.autor')},z.id, z.naziv, z.godiste, z.motor, z.oem, z.opis, z.grad, z.kreiran, m.naziv marka, g.naziv generacija, g.od_god, g.do_god, mo.naziv model,
      p.id ponuda_id, p.cijena_km ponuda_cijena, p.poruka ponuda_poruka,
      (SELECT COUNT(*)::int FROM ponude x WHERE x.zahtjev_id = z.id) broj_ponuda,
      (SELECT json_agg(json_build_object('id', d.id, 'naziv', d.naziv, 'cijena_km', d.cijena_km, 'oem', d.oem))
       FROM (SELECT d.id, d.naziv, d.cijena_km, d.oem FROM dijelovi d
             WHERE d.otpad_id = $1 AND d.status = 'aktivan'
               AND ((z.generacija_id IS NOT NULL AND d.generacija_id = z.generacija_id) OR (z.oem IS NOT NULL AND d.oem_norm = upper(regexp_replace(z.oem, '[^A-Za-z0-9]', '', 'g'))))
             LIMIT 5) d) moguci
    FROM zahtjevi z
    LEFT JOIN marke m ON m.id = z.marka_id LEFT JOIN generacije g ON g.id = z.generacija_id LEFT JOIN modeli mo ON mo.id = g.model_id
    LEFT JOIN ponude p ON p.zahtjev_id = z.id AND p.otpad_id = $1
    WHERE z.status = 'otvoren' AND z.istice > NOW() AND ($2::int IS NULL OR z.id=$2)
    ORDER BY (p.id IS NULL) DESC, z.kreiran DESC LIMIT 100`, [otpadId(req),int(req.query.broj)||null]);
  res.json(rows);
}));

r.post('/zahtjevi/:id/ponuda', asyncH(async (req, res) => {
  const { cijena_km, poruka, dio_id } = req.body || {};
  if (!cijena_km && !poruka) return res.status(400).json({ greska: 'Unesite cijenu ili poruku.' });
  const { rows: [z] } = await q(`SELECT * FROM zahtjevi WHERE id = $1 AND status = 'otvoren'`, [int(req.params.id)]);
  if (!z) return res.status(404).json({ greska: 'Zahtjev više nije otvoren.' });
  const p=await transakcija(async db=>{
    const {rows:[stara]}=await db.query('SELECT cijena_km FROM ponude WHERE zahtjev_id=$1 AND otpad_id=$2 FOR UPDATE',[z.id,otpadId(req)]);
    const {rows:[red]}=await db.query(`INSERT INTO ponude(zahtjev_id,otpad_id,dio_id,cijena_km,poruka,autor) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(zahtjev_id,otpad_id) DO UPDATE SET dio_id=$3,cijena_km=$4,poruka=$5,autor=$6,kreiran=now() RETURNING *`,
      [z.id,otpadId(req),int(dio_id),cijena_km?Number(cijena_km):null,poruka?String(poruka).slice(0,1000):null,req.korisnik.radnik||null]);
    if(red.dio_id&&!(await db.query('SELECT 1 FROM dijelovi WHERE id=$1 AND otpad_id=$2',[red.dio_id,otpadId(req)])).rowCount)
      throw Object.assign(new Error('Dio nije dostupan.'),{status:400});
    await ponudjeno(db,req.korisnik,'zahtjevi',z.id,z.korisnik_id,[{id:red.dio_id,km:red.cijena_km}],z.istice);
    await evidentiraj(db,req.korisnik,'zahtjevi',z.id,'Ponuda',z.naziv+' · '+(stara?.cijena_km||'—')+' → '+(red.cijena_km||'—'));
    return red;
  });
  if (z.korisnik_id) {
    const { rows: [k] } = await q(`SELECT telegram_chat_id FROM korisnici WHERE id = $1`, [z.korisnik_id]);
    const { rows: [o] } = await q(`SELECT naziv FROM otpadi WHERE id = $1`, [otpadId(req)]);
    posalji(k?.telegram_chat_id, poruke.ponuda(p, o.naziv, z));
  }
  res.json(p);
}));

// ---------- Uvoz zaliha ----------

// Provjera samo na zahtjev vlasnika, bez povlačenja ili izmjene zaliha.
r.get('/provjera-zaliha', asyncH(async (req, res) => {
  const { rows: [stanje] } = await q(`
    WITH grupe AS (
      SELECT CASE WHEN spec->>'tocak' IN ('felne','gume','rezervni') THEN 'tockovi' ELSE 'dijelovi' END vrsta,
        count(*) FILTER (WHERE status='aktivan')::int aktivni,
        count(*) FILTER (WHERE status='aktivan' AND vanjska_sifra IS NULL)::int bez_sifre,
        count(*) FILTER (WHERE prodan_na_sajtu AND status='prodan' AND vanjska_sifra IS NOT NULL)::int prodani
      FROM dijelovi WHERE otpad_id=$1 AND kolicina>0 GROUP BY 1
    )
    SELECT (SELECT json_object_agg(vrsta,g) FROM grupe g) grupe,
      (SELECT json_build_object('vrijeme',kreiran,'brojevi',stanje_programa)
       FROM uvozi WHERE otpad_id=$1 AND izvor='program' ORDER BY id DESC LIMIT 1) program,
      (SELECT json_agg(x) FROM (
        SELECT id,naziv,spec->>'interna_sifra' sifra FROM dijelovi
        WHERE otpad_id=$1 AND prodan_na_sajtu AND status='prodan' AND kolicina>0 AND vanjska_sifra IS NOT NULL
        ORDER BY id DESC LIMIT 50
      ) x) stavke`, [otpadId(req)]);
  res.set('Cache-Control','private, no-store').json(stanje);
}));

r.get('/uvozi', asyncH(async (req, res) => {
  const { rows } = await q(`SELECT * FROM uvozi WHERE otpad_id = $1 ORDER BY kreiran DESC LIMIT 20`, [otpadId(req)]);
  res.json(rows);
}));

export default r;
