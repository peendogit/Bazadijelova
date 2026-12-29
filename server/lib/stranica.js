import { createHash } from 'node:crypto';

// Klijent čuva samo trenutno otvorenu stranicu. Niz potpisa čuva redoslijed
// i omogućava da se pošalju samo dodani ili izmijenjeni redovi.
export function posaljiStranicu(req, res, rows, velicina, dodatno = {}) {
  res.set('Cache-Control','private, no-store');
  const lista = rows.slice(0,velicina);
  const jos = rows.length > velicina;
  if (req.query.izmjene !== '1') return res.json({lista,jos,...dodatno});
  const potpisi = lista.map(red => createHash('sha256').update(JSON.stringify(red)).digest('hex').slice(0,24));
  const stari = new Set((req.get('X-BD-Lista') || '').split(','));
  const izmjene = lista.filter((_,i) => !stari.has(potpisi[i]));
  res.json({potpisi, izmjene, jos, ...dodatno});
}
