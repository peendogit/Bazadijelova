// Automatski uvoz zaliha iz programa otpada (npr. dijelovi.delicauto.com) preko API ključa.
//
// POST /api/uvoz
// Header:  X-Api-Key: <ključ iz panela otpada>
// Body:    { "potpuno": true, "dijelovi": [ { "sifra": "123", "naziv": "Far lijevi", "oem": "1K6941005",
//            "marka": "Volkswagen", "model": "Golf", "godiste": 2007, "kategorija": "svjetla",
//            "stanje": "A", "km": 180000, "cijena": 150, "kolicina": 1, "slike": ["https://..."] } ] }
//
// "potpuno": true → dijelovi kojih nema u listi označe se kao prodani (šalje se cijelo stanje).
import { Router } from 'express';
import { q, transakcija } from '../db/index.js';
import { asyncH } from '../lib/util.js';
import { uveziDijelove } from '../lib/uvoz.js';
import { potvrdiStanje } from '../lib/zivo.js';

const r = Router();

// Provjera API ključa: req.otpadId
const kljucOtpada = asyncH(async (req, res, next) => {
  const kljuc = req.get('X-Api-Key');
  if (!kljuc) return res.status(401).json({ greska: 'Nedostaje X-Api-Key.' });
  const { rows: [o] } = await q(`SELECT id FROM otpadi WHERE api_kljuc = $1`, [kljuc]);
  if (!o) return res.status(401).json({ greska: 'Nevažeći API ključ.' });
  req.otpadId = o.id;
  next();
});

// Program javlja "stanje je isto" bez slanja dijelova (za programe koji šalju samo promjene).
// Drži otpad vidljivim; bez ovoga ili uvoza otpad se sakrije nakon ZIVO_SATI sati.
r.post('/potvrda', kljucOtpada, asyncH(async (req, res) => {
  await potvrdiStanje(req.otpadId);
  res.json({ ok: true, potvrdjeno: new Date().toISOString() });
}));

// Rezervacije koje program treba upisati (za programe bez "Adrese za rezervacije")
r.get('/rezervacije', kljucOtpada, asyncH(async (req, res) => {
  const { rows } = await q(`
    SELECT id, akcija, sifra, naziv, rezervisano_do, narudzba_id, kreiran FROM rezervacije_sync
    WHERE otpad_id = $1 AND kanal = 'pull' AND status = 'ceka' ORDER BY id LIMIT 500`, [req.otpadId]);
  res.json({ rezervacije: rows });
}));

// Program potvrdi da je upisao: { "ids": [1, 2] }
r.post('/rezervacije/potvrdi', kljucOtpada, asyncH(async (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger).slice(0, 500);
  if (!ids.length) return res.status(400).json({ greska: 'Pošaljite "ids".' });
  const { rowCount } = await q(
    `UPDATE rezervacije_sync SET status = 'preuzeto', poslano = NOW() WHERE otpad_id = $1 AND kanal = 'pull' AND status = 'ceka' AND id = ANY($2)`,
    [req.otpadId, ids]);
  res.json({ ok: true, potvrdjeno: rowCount });
}));

r.post('/', kljucOtpada, asyncH(async (req, res) => {
  const o = { id: req.otpadId };
  const lista = Array.isArray(req.body) ? req.body : req.body?.dijelovi;
  if (!Array.isArray(lista) || !lista.length) return res.status(400).json({ greska: 'Pošaljite listu "dijelovi".' });
  if (lista.length > 50000) return res.status(400).json({ greska: 'Najviše 50.000 dijelova po pozivu.' });
  const rez = await transakcija((db) =>
    uveziDijelove(db, o.id, lista, { izvor: 'api', potpuno: req.body?.potpuno === true }));
  await potvrdiStanje(o.id);
  res.json(rez);
}));

export default r;
