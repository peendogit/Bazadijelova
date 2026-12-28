import { randomUUID, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { q } from '../db/index.js';
import { asyncH } from './util.js';
import { zabiljeziAdmina } from './dnevnik.js';

// Isti profil pri prijavi i pri svakoj provjeri sesije. Pravo kupovine
// otpada prati odobrenje prodavca, bez zasebnog zahtjeva za servis.
export const profilOtpada = `CASE WHEN k.uloga='otpad' AND o.odobren THEN
  json_build_object('naziv',o.naziv,'ime',COALESCE(NULLIF(k.ime,''),o.naziv),
    'telefon',COALESCE(NULLIF(k.telefon,''),o.telefon),'postanski_broj',o.postanski_broj,'grad',o.grad,'adresa',o.adresa)
  END AS kupovina`;

const razvojna = randomBytes(32);
const produkcija = () => process.env.NODE_ENV === 'production';
export function provjeriKonfiguraciju() {
  if (produkcija() && !process.env.JWT_SECRET?.trim()) throw new Error('JWT_SECRET je obavezan u produkciji.');
}
const tajna = () => {
  provjeriKonfiguraciju();
  return process.env.JWT_SECRET || razvojna;
};
const ime = () => produkcija() ? '__Host-bd_sesija' : 'bd_sesija';
const opcije = () => ({ httpOnly: true, secure: produkcija(), sameSite: 'lax', path: '/' });
const publika = 'baza-v3';

export const demoUkljucen = () => !produkcija() && process.env.DEMO_PRIJAVA === '1';
export const demoEmail = email => String(email).trim().toLowerCase().endsWith('@demo.ba');

function procitaj(req) {
  const prefiks = ime() + '=';
  const cookie = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(prefiks));
  if (!cookie) return null;
  try {
    return jwt.verify(cookie.slice(prefiks.length), tajna(), { audience: publika, algorithms: ['HS256'] });
  } catch { return null; }
}

export async function otvoriSesiju(req, res, k, demoDo = null) {
  const rok = demoDo ? demoDo - Math.floor(Date.now() / 1000)
    : k.uloga === 'admin' ? 8 * 3600 : k.uloga === 'otpad' ? 24 * 3600 : 7 * 86400;
  if (rok <= 0) throw Object.assign(new Error('Prijavite se ponovo.'), { status: 401 });
  const jti = randomUUID();
  const token = jwt.sign({ id: k.id, uloga: k.uloga, otpad_id: k.otpad_id, demoDo }, tajna(),
    { audience: publika, expiresIn: rok, jwtid: jti });
  const stara = procitaj(req);
  if (stara) await q('DELETE FROM sesije WHERE id=$1', [stara.jti]);
  const { rowCount } = await q(`INSERT INTO sesije (id, korisnik_id, istice)
    SELECT $1,id,now() + $2 * interval '1 second' FROM korisnici
    WHERE id=$3 AND lozinka_hash=$4 FOR SHARE`, [jti, rok, k.id, k.lozinka_hash]);
  if (!rowCount) throw Object.assign(new Error('Prijavite se ponovo.'), { status: 401 });
  if (k.uloga === 'admin') await zabiljeziAdmina(k.id, demoDo ? 'Demo prijava' : 'Prijava');
  res.cookie(ime(), token, { ...opcije(), maxAge: rok * 1000 });
}

export async function odjavi(req, res) {
  const sesija = procitaj(req);
  if (sesija) {
    const { rowCount } = await q('DELETE FROM sesije WHERE id=$1', [sesija.jti]);
    if (rowCount && sesija.uloga === 'admin') await zabiljeziAdmina(sesija.id, 'Odjava');
  }
  res.clearCookie(ime(), opcije());
  res.json({ ok: true });
}

export const opcionalno = asyncH(async (req, res, next) => {
  const t = procitaj(req);
  if (!t) return next();
  const { rows: [k] } = await q(`SELECT k.id,k.uloga,k.otpad_id,k.email,k.ime,k.telefon,k.servis,k.provjera,${profilOtpada},
      (o.odobren OR o.ceka_odobrenje) AS pristup
    FROM sesije s JOIN korisnici k ON k.id=s.korisnik_id
    LEFT JOIN otpadi o ON o.id=k.otpad_id
    WHERE s.id=$1 AND k.id=$2 AND s.istice>now()`, [t.jti, t.id]);
  if (k && k.uloga === t.uloga && k.otpad_id === t.otpad_id &&
      (k.uloga !== 'otpad' || k.pristup) &&
      (demoEmail(k.email) ? demoUkljucen() && t.demoDo > Date.now() / 1000 : !t.demoDo)) {
    req.korisnik = { ...k, demoDo: t.demoDo };
  }
  next();
});

export function prijavljen(req, res, next) {
  return opcionalno(req, res, err => {
    if (err) return next(err);
    if (!req.korisnik) return res.status(401).json({ greska: 'Prijavite se.' });
    res.set('Cache-Control', 'private, no-store');
    next();
  });
}

export function uloga(...dozvoljene) {
  return (req, res, next) => prijavljen(req, res, err => {
    if (err) return next(err);
    if (!dozvoljene.includes(req.korisnik.uloga)) return res.status(403).json({ greska: 'Nemate pristup.' });
    next();
  });
}
