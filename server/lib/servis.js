import { promijeniStatus } from './prodaja.js';

export function odbij(poruka, status=409) {
  throw Object.assign(new Error(poruka), { status });
}

export function postanskiBroj(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || !/^[0-9]{5}$/.test(v.trim())) odbij('Poštanski broj mora imati pet cifara.',400);
  return v.trim();
}

export function podaciServisa(b) {
  const profil = { postanski_broj: postanskiBroj(b.postanski_broj) };
  for (const k of ['naziv','jib','grad','adresa','ime','telefon']) {
    const v = typeof b[k] === 'string' && b[k].trim();
    if (!v || v.length>160) odbij('Popunite sve podatke servisa.',400);
    profil[k]=v;
  }
  if (!/^(?:\d{9}|\d{13})$/.test(profil.jib)) odbij('Unesite JIB (13 cifara) ili PIB (9 cifara).',400);
  return profil;
}

export function samoServis(req,res,next) {
  const k = req.korisnik;
  if (k?.uloga === 'otpad' && k.otpad_id && k.kupovina) {
    req.korisnik = { ...k, servis:k.kupovina, telefon:k.kupovina.telefon, ime:k.kupovina.ime };
    return next();
  }
  if (req.korisnik?.uloga !== 'kupac' || req.korisnik.provjera !== 'odobren')
    return res.status(403).json({greska:'Potreban je odobren servis ili otpad.'});
  next();
}

export function iznos(v, nula=false) {
  const tekst = String(v ?? '').trim().replace(',','.');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(tekst) || (!nula && !Number(tekst))) odbij('Unesite ispravan iznos u KM.',400);
  return Number(tekst);
}

export const ponuda = `LEFT JOIN LATERAL (
  SELECT id, autor, status, ponuda_km, vrijedi_do FROM upiti
  WHERE korisnik_id=$2 AND dio_id=d.id AND otpad_id=d.otpad_id AND za_cijenu
  ORDER BY id DESC LIMIT 1
) u ON true`;
export const cijena = `CASE WHEN d.cijena_km>0 THEN d.cijena_km
  WHEN u.vrijedi_do>now() AND u.status='odgovoren' THEN u.ponuda_km END`;

export async function odgovori(db,id,otpad,v) {
  const {rows:[u]}=await db.query(`UPDATE upiti SET ponuda_km=$3, status='odgovoren',
    odgovoreno=now(), vrijedi_do=now()+interval '24 hours' * (SELECT ponuda_dana FROM otpadi WHERE id=$2)
    WHERE id=$1 AND otpad_id=$2 AND za_cijenu AND status='novi' RETURNING id`,[id,otpad,iznos(v)]);
  if (!u) odbij('Upit nije dostupan ili je već obrađen.');
  return u;
}

// Panel i Telegram koriste ista pravila, uz zaključavanje prije promjene zaliha.
export async function obradiNarudzbu(db,id,otpad,{status,razlog,posiljka,postarina},servis=null,ocekivaniStatus) {
  const {rows:[n]}=await db.query('SELECT * FROM narudzbe WHERE id=$1 AND otpad_id=$2 FOR UPDATE',[id,otpad]);
  if (!n || (servis!==null && (n.korisnik_id!==servis || status!=='otkazana' || postarina!==undefined)))
    odbij('Narudžba nije dostupna.',404);
  if (ocekivaniStatus && n.status!==ocekivaniStatus) odbij('Status se već promijenio. Osvježite narudžbu.');
  if (status === 'broj') {
    if (n.nacin !== 'dostava' || !['poslana','zavrsena'].includes(n.status))
      odbij('Broj se može dopisati samo za poslatu pošiljku.');
    if (n.posiljka?.trim()) odbij('Broj pošiljke je već upisan.');
    const broj = typeof posiljka === 'string' && posiljka.trim();
    if (!broj || broj.length > 100) odbij('Unesite broj pošiljke do 100 znakova.',400);
    return (await db.query('UPDATE narudzbe SET posiljka=$2 WHERE id=$1 RETURNING *',[id,broj])).rows[0];
  }
  if (postarina!==undefined) {
    if (!n.dostava_po_dogovoru || n.status==='otkazana') odbij('Nije moguće dopisati poštarinu.');
    return (await db.query('UPDATE narudzbe SET naknadna_dostava=$2 WHERE id=$1 RETURNING *',[id,iznos(postarina,true)])).rows[0];
  }
  const dozvoljeno={nova:['potvrdjena','otkazana'],potvrdjena:['poslana','otkazana']};
  if (!dozvoljeno[n.status]?.includes(status)) odbij('Narudžba je već obrađena. Osvježite prikaz.');
  const razlogTekst=typeof razlog==='string' && razlog.trim();
  if (status==='otkazana' && !razlogTekst) odbij('Unesite razlog otkazivanja.',400);
  await db.query('UPDATE narudzbe SET razlog=$2,posiljka=$3 WHERE id=$1',
    [id,status==='otkazana'?razlogTekst.slice(0,500):null,status==='poslana'?String(posiljka||'').trim().slice(0,100):null]);
  return promijeniStatus(db,id,otpad,status);
}

export const prijedlog = `(SELECT p.ponuda_km FROM upiti p
  WHERE p.otpad_id=u.otpad_id AND p.dio_id=u.dio_id AND p.za_cijenu AND p.ponuda_km IS NOT NULL
  ORDER BY p.odgovoreno DESC,p.id DESC LIMIT 1)`;
