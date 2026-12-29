import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { transakcija } from '../db/index.js';
import { demoEmail } from './auth.js';
import { odbij, podaciServisa, postanskiBroj } from './servis.js';
import { mapaLink } from './mapa.js';
import { slugify } from './util.js';

function tekst(v, max = 160) {
  if (v == null) return '';
  if (typeof v !== 'string' || v.trim().length > max) odbij('Provjerite dužinu unesenih podataka.',400);
  return v.trim();
}

function podaciOtpada(b, novi) {
  const naziv = tekst(b.naziv);
  const grad = tekst(b.grad);
  const jib = tekst(b.jib);
  const mapa = tekst(b.mapa_link,2048);
  const dana = Number(b.ponuda_dana ?? 3);
  if (!naziv || !grad) odbij('Unesite naziv i grad otpada.',400);
  if ((novi || jib) && !/^(?:\d{9}|\d{13})$/.test(jib)) odbij('JIB ima 13 cifara, a PIB 9.',400);
  if (mapa && !mapaLink(mapa)) odbij('Provjerite link lokacije na mapi.',400);
  if (!Number.isInteger(dana) || dana < 1 || dana > 365) odbij('Rok ponude mora biti od 1 do 365 dana.',400);
  return { naziv, grad, jib, adresa:tekst(b.adresa), postanski_broj:postanskiBroj(b.postanski_broj),
    telefon:tekst(b.telefon), viber:tekst(b.viber), whatsapp:tekst(b.whatsapp),
    opis:tekst(b.opis,10000), dostava:tekst(b.dostava_info,5000), mapa:mapaLink(mapa)||'', dana };
}

export async function snimiProfil(req,res) {
  if (req.korisnik.demoDo || demoEmail(req.korisnik.email)) odbij('Nije dostupno u demo režimu.',403);
  const novi = req.method === 'POST';
  const otpad = req.params.tip === 'otpadi';
  const id = Number(req.params.id);
  if ((!otpad && req.params.tip !== 'servisi') || (!novi && (!Number.isSafeInteger(id) || id < 1)))
    odbij('Profil nije pronađen.',404);
  const b = req.body || {};
  const p = otpad ? podaciOtpada(b,novi) : podaciServisa(b);
  const email = tekst(b.email,254).toLowerCase();
  if ((novi || !otpad || email) && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || demoEmail(email)))
    odbij('Unesite ispravan e-mail.',400);
  if (novi && (typeof b.lozinka !== 'string' || b.lozinka.trim().length < 8 || Buffer.byteLength(b.lozinka)>72))
    odbij('Lozinka mora imati najmanje 8 znakova i najviše 72 bajta.',400);
  const hash = novi ? await bcrypt.hash(b.lozinka,10) : null;
  try {
    const rezultat = await transakcija(async db => {
      await db.query("SET LOCAL lock_timeout = '5s'");
      if (novi || !otpad) {
        const postoji = await db.query('SELECT 1 FROM korisnici WHERE lower(email)=$1 AND id IS DISTINCT FROM $2',[email,novi ? null : id]);
        if (postoji.rows.length) odbij('Nalog s ovim e-mailom već postoji.');
      }
      if (novi) {
        const postoji = await db.query(otpad
          ? 'SELECT 1 FROM otpadi WHERE jib=$1 OR lower(email)=$2'
          : "SELECT 1 FROM korisnici WHERE uloga='kupac' AND servis->>'jib'=$1",otpad ? [p.jib,email] : [p.jib]);
        if (postoji.rows.length) odbij('Profil već postoji. Uredite postojeći profil.');
      }
      let otpadId = null;
      if (otpad) {
        const polja = [p.naziv,p.grad,p.adresa,p.postanski_broj,p.telefon,email||null,p.jib||null,p.viber||null,
          p.whatsapp||null,p.opis,p.dostava,p.mapa,p.dana];
        if (novi) {
          const slug = slugify(p.naziv) || 'otpad';
          const zauzet = await db.query('SELECT 1 FROM otpadi WHERE slug=$1',[slug]);
          const {rows:[o]} = await db.query(`INSERT INTO otpadi
            (naziv,grad,adresa,postanski_broj,telefon,email,jib,viber,whatsapp,opis,dostava_info,mapa_link,ponuda_dana,
             slug,api_kljuc,odobren,ceka_odobrenje)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,true,false) RETURNING id`,
            [...polja,zauzet.rows.length ? slug+'-'+randomBytes(4).toString('hex') : slug,randomBytes(24).toString('hex')]);
          otpadId = o.id;
        } else {
          const {rows:[o]} = await db.query(`UPDATE otpadi SET naziv=$1,grad=$2,adresa=$3,postanski_broj=$4,
            telefon=$5,email=$6,jib=COALESCE($7,jib),viber=$8,whatsapp=$9,opis=$10,dostava_info=$11,mapa_link=$12,ponuda_dana=$13
            WHERE id=$14 RETURNING id`,[...polja,id]);
          if (!o) odbij('Otpad nije pronađen.',404);
          return o;
        }
      }
      if (novi) {
        const {rows:[k]} = await db.query(`INSERT INTO korisnici
          (email,lozinka_hash,ime,telefon,uloga,otpad_id,servis,provjera)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          [email,hash,p.ime||p.naziv,p.telefon,otpad?'otpad':'kupac',otpadId,otpad?null:p,otpad?null:'odobren']);
        return {id:otpadId ?? k.id};
      }
      const {rows:[k]} = await db.query(`SELECT email FROM korisnici WHERE id=$1 AND uloga='kupac'
        AND servis IS NOT NULL FOR UPDATE`,[id]);
      if (!k || demoEmail(k.email)) odbij('Servis nije pronađen.',404);
      await db.query('UPDATE korisnici SET email=$1,ime=$2,telefon=$3,servis=$4 WHERE id=$5',
        [email,p.ime,p.telefon,p,id]);
      if (k.email.toLowerCase()!==email) await db.query('DELETE FROM sesije WHERE korisnik_id=$1',[id]);
      return {id};
    });
    res.json(rezultat);
  } catch (e) {
    if (e.code==='23505') odbij('Nalog ili profil već postoji.');
    if (e.code==='55P03') odbij('Profil je zauzet. Pokušajte ponovo.');
    throw e;
  }
}
