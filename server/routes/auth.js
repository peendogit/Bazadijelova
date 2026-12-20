import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { q, transakcija } from '../db/index.js';
import { asyncH, slugify } from '../lib/util.js';
import { potpisi, prijavljen } from '../lib/auth.js';
import { obavijestiAdmina } from '../lib/telegram.js';

const r = Router();

const demoEmail = email => String(email).trim().toLowerCase().endsWith('@demo.ba');
const vlasnik = k => k.uloga === 'admin' && !demoEmail(k.email)
  && k.email.toLowerCase() === process.env.ADMIN_EMAIL?.trim().toLowerCase();
const demoDostupan = (k, demoDo) => process.env.DEMO_PRIJAVA === '1'
  && (vlasnik(k) || (demoEmail(k.email) && demoDo > Date.now() / 1000));

const javniKorisnik = (k, demoDo = null) => ({ mozeDemo: demoDostupan(k, demoDo), id: k.id, email: k.email, ime: k.ime, telefon: k.telefon, uloga: k.uloga, otpad_id: k.otpad_id });

// Registracija kupca ili otpada. Otpad čeka odobrenje admina prije nego što se dijelovi vide javno.
r.post('/registracija', asyncH(async (req, res) => {
  const { email, lozinka, ime, telefon, tip, otpad } = req.body || {};
  if (typeof email !== 'string' || demoEmail(email) || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ greska: 'Unesite ispravan email.' });
  if (!lozinka || lozinka.length < 6) return res.status(400).json({ greska: 'Lozinka mora imati bar 6 znakova.' });
  const { rows: [postoji] } = await q(`SELECT id FROM korisnici WHERE lower(email) = lower($1)`, [email]);
  if (postoji) return res.status(409).json({ greska: 'Nalog sa ovim emailom već postoji.' });
  const hash = await bcrypt.hash(lozinka, 10);

  const korisnik = await transakcija(async (db) => {
    let otpadId = null;
    let ulogaK = 'kupac';
    if (tip === 'otpad') {
      if (!otpad?.naziv || !otpad?.grad) throw Object.assign(new Error('Unesite naziv i grad otpada.'), { status: 400 });
      let slug = slugify(otpad.naziv);
      const { rows: [zauzet] } = await db.query(`SELECT 1 FROM otpadi WHERE slug = $1`, [slug]);
      if (zauzet) slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
      const { rows: [o] } = await db.query(
        `INSERT INTO otpadi (naziv, slug, grad, adresa, telefon, email, api_kljuc)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [otpad.naziv, slug, otpad.grad, otpad.adresa || null, telefon || null, email,
         crypto.randomBytes(24).toString('hex')]
      );
      otpadId = o.id;
      ulogaK = 'otpad';
    }
    const { rows: [k] } = await db.query(
      `INSERT INTO korisnici (email, lozinka_hash, ime, telefon, uloga, otpad_id)
       VALUES (lower($1),$2,$3,$4,$5,$6) RETURNING *`,
      [email, hash, ime || null, telefon || null, ulogaK, otpadId]
    );
    return k;
  });
  if (korisnik.uloga === 'otpad')
    obavijestiAdmina(`🏭 Novi otpad čeka odobrenje: <b>${String(otpad.naziv).replace(/[<>&]/g, '')}</b>, ${String(otpad.grad).replace(/[<>&]/g, '')}\n📞 ${telefon || '-'}`);
  res.json({ token: potpisi(korisnik), korisnik: javniKorisnik(korisnik) });
}));

r.post('/prijava', asyncH(async (req, res) => {
  const { email, lozinka } = req.body || {};
  const { rows: [k] } = await q(`SELECT * FROM korisnici WHERE lower(email) = lower($1)`, [email || '']);
  if (!k || demoEmail(k.email) || !(await bcrypt.compare(lozinka || '', k.lozinka_hash)))
    return res.status(401).json({ greska: 'Pogrešan email ili lozinka.' });
  res.json({ token: potpisi(k), korisnik: javniKorisnik(k) });
}));

// Stari tokeni nisu razlikovali javne demo sesije od redovnih prijava.
r.use('/demo', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
}, prijavljen, asyncH(async (req, res, next) => {
  const { rows: [k] } = await q('SELECT email, uloga FROM korisnici WHERE id = $1', [req.korisnik.id]);
  if (!k || !demoDostupan(k, req.korisnik.demoDo))
    return res.status(403).json({ greska: 'Nemate pristup.' });
  next();
}));

r.get('/demo', asyncH(async (_req, res) => {
  const { rows } = await q(`
    SELECT k.email, k.ime, k.uloga, o.naziv otpad FROM korisnici k LEFT JOIN otpadi o ON o.id = k.otpad_id
    WHERE k.email LIKE '%@demo.ba'
    ORDER BY CASE k.uloga WHEN 'kupac' THEN 0 WHEN 'otpad' THEN 1 ELSE 2 END, k.email`);
  res.json({ ukljucen: true, nalozi: rows });
}));

r.post('/demo', asyncH(async (req, res) => {
  const email = String(req.body?.email || '');
  if (!email.endsWith('@demo.ba')) return res.status(400).json({ greska: 'Samo demo nalozi.' });
  const { rows: [k] } = await q(`SELECT * FROM korisnici WHERE email = $1`, [email]);
  if (!k) return res.status(404).json({ greska: 'Demo nalog ne postoji. Pokreni npm run seed:demo.' });
  // Promjena demo uloge ne produžava sesiju.
  const demoDo = req.korisnik.demoDo || Math.floor(Date.now() / 1000) + 3600;
  res.json({ token: potpisi(k, demoDo), korisnik: javniKorisnik(k, demoDo) });
}));

r.get('/ja', prijavljen, asyncH(async (req, res) => {
  const { rows: [k] } = await q(`SELECT * FROM korisnici WHERE id = $1`, [req.korisnik.id]);
  if (!k) return res.status(401).json({ greska: 'Nalog ne postoji.' });
  res.json(javniKorisnik(k, req.korisnik.demoDo));
}));

export default r;
