// Bilježenje potražnje: pretrage, pregledi dijelova, upiti, "Tražim dio" i narudžbe.
// Ne čuva IP ni lične podatke: posjetilac je dnevni anonimni otisak (hash), služi samo da se ne broji duplo.
import crypto from 'crypto';
import { q } from '../db/index.js';
import { normOem } from './util.js';
import { ucitajTipove, nadjiTip } from './tipovi.js';
import { sajt } from './seo.js';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|viber|telegram|curl|wget|python|headless|lighthouse/i;
const PAUZA_MS = 30 * 60000; // ista pretraga istog posjetioca broji se jednom u 30 min

const vidjeno = new Map();
setInterval(() => {
  const sad = Date.now();
  for (const [k, t] of vidjeno) if (sad - t > PAUZA_MS) vidjeno.delete(k);
}, 10 * 60000).unref();

let tipovi = null, tipoviVrijeme = 0;
export async function tipIzTeksta(tekst) {
  if (!tekst) return null;
  if (!tipovi || Date.now() - tipoviVrijeme > 10 * 60000) { tipovi = await ucitajTipove(); tipoviVrijeme = Date.now(); }
  return nadjiTip(tipovi, tekst);
}

// Tekst pretrage liči na OEM broj: bar 6 znakova, ima cifru, nema običnih riječi ("golf 5 far" nije OEM, "1K0 615 301 AA" jeste)
export function oemIzTeksta(tekst) {
  const t = String(tekst || '').trim();
  const n = normOem(t);
  if (n.length < 6 || !/\d/.test(n)) return null;
  const rijeci = t.split(/\s+/);
  if (rijeci.length > 5 || rijeci.some((w) => /^[a-zčćšđž]{3,}$/i.test(w))) return null;
  return n;
}

function posjetilac(req) {
  const dan = new Date().toISOString().slice(0, 10);
  return crypto.createHash('sha1').update(`${req.ip}|${req.get('user-agent') || ''}|${dan}`).digest('hex').slice(0, 16);
}

// Upiše događaj u pozadini; greška nikad ne ruši zahtjev kupca
export function zabiljezi(req, d) {
  try {
    const ua = req.get('user-agent') || '';
    if (!ua || BOT.test(ua)) return;
    if (req.korisnik?.uloga === 'admin' || req.korisnik?.uloga === 'otpad') return; // otpadi i admin ne kvare statistiku
    const p = posjetilac(req);
    const kljuc = `${p}|${d.vrsta}|${d.dio_id || ''}|${d.generacija_id || ''}|${d.kategorija || d.kategorija_id || ''}|${d.oem_norm || ''}|${(d.tekst || '').toLowerCase()}`;
    if (vidjeno.has(kljuc)) return;
    vidjeno.set(kljuc, Date.now());
    const srbija = sajt(req).srbija;
    q(`INSERT INTO potraznja (vrsta, marka_id, generacija_id, kategorija_id, tip_id, oem_norm, tekst, rezultata, dio_id, otpad_id, srbija, posjetilac)
       VALUES ($1,
         COALESCE($2::int, (SELECT id FROM marke WHERE slug = $13), (SELECT mo.marka_id FROM generacije g JOIN modeli mo ON mo.id = g.model_id WHERE g.id = $3::int)),
         $3, COALESCE($4::int, (SELECT id FROM kategorije WHERE slug = $14)), $5, $6, $7, $8, $9, $10, $11, $12)`,
      [d.vrsta, d.marka_id || null, d.generacija_id || null, d.kategorija_id || null, d.tip_id || null,
       d.oem_norm || null, d.tekst ? String(d.tekst).slice(0, 120) : null, d.rezultata ?? null,
       d.dio_id || null, d.otpad_id || null, srbija, p, d.marka || null, d.kategorija || null])
      .catch((e) => console.error('Potražnja:', e.message));
  } catch (e) { console.error('Potražnja:', e.message); }
}

// Briše stare zapise (čuva ~13 mjeseci, da se vidi i sezona)
export function pokreniCiscenje() {
  const krug = () => q(`DELETE FROM potraznja WHERE kreiran < NOW() - INTERVAL '400 days'`).catch(() => {});
  setTimeout(krug, 5 * 60000);
  setInterval(krug, 24 * 3600000);
}
