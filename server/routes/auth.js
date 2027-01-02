import { postanskiBroj, podaciServisa } from '../lib/servis.js';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { q, transakcija } from '../db/index.js';
import { asyncH, slugify } from '../lib/util.js';
import { prijave, registracije } from '../lib/sigurnost.js';
import { profilOtpada, otvoriSesiju, odjavi, opcionalno, prijavljen, demoEmail, demoUkljucen } from '../lib/auth.js';
import { obavijestiAdmina } from '../lib/telegram.js';

const r = Router();

r.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
r.post('/odjava', asyncH(odjavi));
const vlasnik = k => k.uloga === 'admin' && !demoEmail(k.email)
  && k.email.toLowerCase() === process.env.ADMIN_EMAIL?.trim().toLowerCase();
const demoDostupan = (k, demoDo) => demoUkljucen()
  && (vlasnik(k) || (demoEmail(k.email) && demoDo > Date.now() / 1000));

const javniKorisnik = (k, demoDo = null) => ({ radnik:k.radnik,prava:k.prava,funkcija:k.funkcija,minuta:k.minuta,servis:k.kupovina || k.servis, provjera:k.uloga==='otpad' ? (k.kupovina ? 'odobren' : null) : k.provjera, mozeDemo: demoDostupan(k, demoDo), id: k.id, email: k.email, ime: k.ime, telefon: k.telefon, uloga: k.uloga, otpad_id: k.otpad_id });

// Registracija kupca ili otpada. Otpad čeka odobrenje admina prije nego što se dijelovi vide javno.
r.post('/registracija', registracije, asyncH(async (req, res) => {
  const { email, lozinka, ime, telefon, tip, otpad } = req.body || {};
  if (typeof email !== 'string' || demoEmail(email) || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ greska: 'Unesite ispravan email.' });
  if (typeof lozinka !== 'string' || lozinka.length < 6) return res.status(400).json({ greska: 'Lozinka mora imati bar 6 znakova.' });
  const { rows: [postoji] } = await q(`SELECT id FROM korisnici WHERE lower(email) = lower($1) UNION ALL SELECT id FROM radnici WHERE email=lower($1)`, [email]);
  if (postoji) return res.status(409).json({ greska: 'Nalog sa ovim emailom već postoji.' });
  const servis = tip === 'servis' ? podaciServisa(req.body) : null;
  const jib = typeof req.body.jib === 'string' ? req.body.jib.trim() : '';
  if (tip === 'otpad' && !/^(?:\d{9}|\d{13})$/.test(jib))
    return res.status(400).json({ greska: 'Unesite JIB (13 cifara) ili PIB (9 cifara).' });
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
        `INSERT INTO otpadi (naziv, slug, grad, adresa, telefon, email, api_kljuc, ceka_odobrenje, jib, postanski_broj)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,$9) RETURNING id`,
        [otpad.naziv, slug, otpad.grad, otpad.adresa || null, telefon || null, email,
         crypto.randomBytes(24).toString('hex'), jib, postanskiBroj(otpad.postanski_broj)]
      );
      otpadId = o.id;
      ulogaK = 'otpad';
    }
    const { rows: [k] } = await db.query(
      `INSERT INTO korisnici (email, lozinka_hash, ime, telefon, uloga, otpad_id, servis, provjera)
       VALUES (lower($1),$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [email, hash, ime || null, telefon || null, ulogaK, otpadId, servis, servis ? 'ceka' : null]
    );
    return k;
  });
  if (korisnik.uloga === 'otpad')
    obavijestiAdmina(`🏭 Novi otpad čeka odobrenje: <b>${String(otpad.naziv).replace(/[<>&]/g, '')}</b>, ${String(otpad.grad).replace(/[<>&]/g, '')}\n📞 ${telefon || '-'}`);
  await otvoriSesiju(req, res, korisnik);
  res.json({ korisnik: javniKorisnik(korisnik) });
}));

r.post('/prijava', prijave, asyncH(async (req, res) => {
  const { email, lozinka } = req.body || {};
  const adresa = typeof email === 'string' ? email.trim() : '';
  const { rows: [k] } = await q(`SELECT k.*, ${profilOtpada} FROM korisnici k LEFT JOIN otpadi o ON o.id=k.otpad_id
    WHERE lower(k.email) = lower($1) AND (k.uloga <> 'otpad' OR o.odobren OR o.ceka_odobrenje)`, [adresa]);
  if(!k&&typeof lozinka==='string'){
    const {rows:[r]}=await q(`SELECT k.*,r.id radnik,r.verzija,r.lozinka,r.ime,r.email,r.telefon,r.prava,r.uloga funkcija,
      json_build_object('naziv',o.naziv) kupovina FROM radnici r JOIN korisnici k ON k.id=r.vlasnik AND k.otpad_id=r.otpad
      JOIN otpadi o ON o.id=r.otpad WHERE k.uloga='otpad' AND o.odobren AND r.email=lower($1) AND r.aktivan`,[adresa]);
    if(r?.lozinka&&await bcrypt.compare(lozinka,r.lozinka)){
      await otvoriSesiju(req,res,r);
      return res.json({korisnik:javniKorisnik(r)});
    }
  }
  if (!k || demoEmail(k.email) || typeof lozinka !== 'string' || !(await bcrypt.compare(lozinka, k.lozinka_hash)))
    return res.status(401).json({ greska: 'Pogrešan email ili lozinka.' });
  await otvoriSesiju(req, res, k);
  res.json({ korisnik: javniKorisnik(k) });
}));

r.use('/demo', prijavljen, (req, res, next) => {
  if (!demoDostupan(req.korisnik, req.korisnik.demoDo))
    return res.status(403).json({ greska: 'Nemate pristup.' });
  next();
});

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
  await otvoriSesiju(req, res, k, demoDo);
  res.json({ korisnik: javniKorisnik(k, demoDo) });
}));

r.get('/sesija', opcionalno, (req, res) => {
  const k = req.korisnik;
  res.json(k ? javniKorisnik(k, k.demoDo) : null);
});

r.get('/ja', prijavljen, (req, res) => {
  res.json(javniKorisnik(req.korisnik, req.korisnik.demoDo));
});

r.put('/servis', prijavljen, asyncH(async (req,res)=>{
  const profil=podaciServisa(req.body || {});
  const {rows:[k]}=await q(`UPDATE korisnici SET servis=$2, provjera='ceka', ime=$3, telefon=$4
    WHERE id=$1 AND uloga='kupac' AND provjera IS DISTINCT FROM 'odobren' RETURNING *`,
    [req.korisnik.id,profil,profil.ime,profil.telefon]);
  if (!k) return res.status(403).json({greska:'Nije moguće poslati zahtjev.'});
  res.json(javniKorisnik(k));
}));
export default r;
