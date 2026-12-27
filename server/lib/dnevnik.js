import { q } from '../db/index.js';
import { asyncH } from './util.js';

export async function zabiljeziAdmina(id, radnja, status = 200, db = { query: q }) {
  const { rows } = await db.query(
    'INSERT INTO admin_dnevnik (admin_id, radnja, status) VALUES ($1,$2,$3) RETURNING id',
    [id, radnja, status]);
  return rows[0].id;
}

const broj = x => ['number','string'].includes(typeof x) && /^\d{1,10}$/.test(String(x)) ? ' #' + x : '';

// U zapis ulaze samo poznate radnje i numerički identifikatori.
function opis(req) {
  const put = req.path.toLowerCase().replace(/\/$/, '');
  const b = req.body || {};
  if (/^\/otpadi\/\d+\/lozinka$/.test(put))
    return 'Promjena lozinke otpada' + broj(put.split('/')[2]);
  if (/^\/otpadi\/\d+\/nalog$/.test(put))
    return 'Kreiranje naloga za otpad' + broj(put.split('/')[2]);
  const otpad = req.baseUrl.toLowerCase().endsWith('/moj-otpad');
  if (!otpad && /^\/servisi\/\d+$/.test(put))
    return (b.provjera==='odobren'?'Odobri servis':'Odbij servis')+broj(put.split('/')[2]);
  if (!otpad && /^\/otpadi\/\d+$/.test(put)) {
    const radnja = typeof b.odobren === 'boolean' ? (b.odobren ? 'Odobri' : 'Blokiraj')
      : b.paket === 'pro' ? 'Uključi Pro za' : 'Promijeni paket za';
    return radnja + ' otpad' + broj(put.split('/')[2]);
  }
  if (!otpad && ['/vozila', '/javni-tipovi'].includes(put)) {
    const vrsta = ['marka', 'model', 'generacija'].includes(b.vrsta) ? b.vrsta : 'tip dijela';
    const radnja = b.spoji ? 'Spajanje' : b.obrisi ? 'Brisanje' : b.id ? 'Izmjena' : 'Dodavanje';
    return radnja + ' – ' + vrsta + broj(b.id) + (b.spoji ? ' u' + broj(b.spoji) : '');
  }
  const meta = otpad ? 'Otpad' + broj(req.query.otpad) : 'Admin';
  // Putanje koje nisu dio panela nikada ne bilježimo kao korisnički tekst.
  const ruta = req.route?.path || '';
  return meta + ' · ' + req.method + ' ' + ruta.replace(':id', broj(req.params?.id).trim());
}

export const dnevnik = asyncH(async (req, res, next) => {
  if (req.korisnik.uloga !== 'admin' || ['GET','HEAD','OPTIONS'].includes(req.method)) return next();
  const id = await zabiljeziAdmina(req.korisnik.id, 'Zahtjev u obradi', null);
  let zavrsen = false;
  function zavrsi(status) {
    if (zavrsen) return;
    zavrsen = true;
    q('UPDATE admin_dnevnik SET radnja=$2, status=$3 WHERE id=$1', [id, opis(req), status])
      .catch(() => console.error('Nije upisan ishod administratorske radnje.'));
  }
  res.once('finish', () => zavrsi(res.statusCode));
  res.once('close', () => zavrsi(499));
  next();
});
