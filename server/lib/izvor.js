import { izShopa } from './tockovi.js';
// Automatsko povlačenje stanja iz programa otpada.
// Podržan format: "shop-api" iz Delić programa za dijelove (isti API koji koristi webshop):
//   GET <url>/shop-api/parts?after=&limit=   (header X-Api-Key)
// Svakih 15 minuta povuče sve dijelove na stanju; što je prodano u programu, ovdje se označi kao prodano.
import { gzipSync, gunzipSync } from 'node:zlib';
import { q, transakcija } from '../db/index.js';
import { uveziDijelove } from './uvoz.js';
import { potvrdiStanje } from './zivo.js';

const STRANA = 500;

// Jedan dio iz shop-api u red za uvoz
export function mapirajDio(p, baza) {
  const naziv = [p.type, p.side].filter(Boolean).join(' ').trim() || p.group || 'Dio';
  const motor = [p.displacement ? `${(Number(p.displacement) / 1000).toFixed(1)}` : null, p.engineCode]
    .filter(Boolean).join(' ');
  const detalji = [
    p.gearbox && `Mjenjač: ${p.gearbox}${p.gears ? ` ${p.gears} brz.` : ''}${p.gearboxCode ? ` (${p.gearboxCode})` : ''}`,
    p.body && `Karoserija: ${p.body}`,
    p.drive && `Pogon: ${p.drive}`,
    p.internal && `Šifra u otpadu: ${p.internal}`,
  ].filter(Boolean);
  // model iz programa je npr. "GOLF V" ili "A4 B7"; godina iz "(04-08)"
  const god = String(p.vehicle || '').match(/\((\d{2})-(\d{2})?\)/);
  const godiste = god ? (Number(god[1]) > 50 ? 1900 : 2000) + Number(god[1]) : null;
  return {
    sifra: String(p.id),
    vozilo_id: p.vehicleId ?? p.donor?.id, donor: p.donor,
    interna_sifra: p.internal, kod_boje: p.colorCode || p.paintCode || p.kod_boje,
    mjenjac: p.gearbox, broj_brzina: p.gears, kod_mjenjaca: p.gearboxCode,
    karoserija: p.body, pogon: p.drive,
    euro_norma: p.euro_norma ?? p.euroNorm ?? p.euroStandard ?? p.euro,
    kw: p.power, ccm: p.displacement, kod_motora: p.engineCode,
    model_izvora: p.model, tip_izvora: p.type, strana_dijela: p.side, vozilo: p.vehicle, drugi_oem: p.catalog2,
    tip: p.type || null,
    naziv,
    oem: p.catalog || null,
    marka: p.make || null,
    model: p.model || null,
    generacija: p.model || null,
    godiste: Number(p.year) > 1950 ? Number(p.year) : godiste,
    km: Number(p.mileage) > 0 ? Number(p.mileage) : null,
    kategorija: p.group || null,
    cijena: p.price ?? 0,
    kolicina: p.available ? p.qty || 1 : 0,
    motor: motor || null,
    gorivo: p.fuel || null,
    opis: [p.note, ...detalji].filter(Boolean).join('\n') || null,
    // shop šalje pune adrese slika (https://...), Delić program samo ime fajla
    slike: (p.images || []).map((img) => (/^https?:\/\//.test(img) ? img : `${baza}/img/${img}`)),
  };
}

// Preuzimanje završi prije otvaranja transakcije. Čuvaj samo komprimovane
// stranice i po jedan primjerak vozila, a pri upisu raspakuj po jednu stranicu.
export class StraniceUvoza {
  length = 0;
  vozila = new Map();
  paketi = [];
  dodaj(redovi) {
    for (const red of redovi) {
      if (red.vozilo_id && !this.vozila.has(red.vozilo_id)) this.vozila.set(red.vozilo_id,red);
    }
    this.paketi.push(gzipSync(JSON.stringify(redovi,(k,v)=>k==='donor' ? undefined : v),{level:1}));
    this.length += redovi.length;
  }
  *stranice() {
    for (const paket of this.paketi) yield JSON.parse(gunzipSync(paket).toString());
  }
}

export async function povuciSve(url, kljuc, napredak, zahtjev = fetch, sve = []) {
  const baza = url.replace(/\/+$/, '');
  let after = 0;
  let tockovi;
  for (let i = 0; i < 400; i++) {
    const res = await zahtjev(`${baza}/shop-api/parts?after=${after}&limit=${STRANA}${i===0 ? "&wheels=1" : ""}`, {
      headers: { 'X-Api-Key': kljuc }, signal: AbortSignal.timeout(60000),
    });
    if (res.status === 401) throw new Error('Program odbija API ključ (provjerite SHOP_API_KEY).');
    if (!res.ok) throw new Error(`Program je vratio grešku ${res.status}.`);
    const d = await res.json();
    if (!Array.isArray(d?.items) || !Object.hasOwn(d, 'next')) throw new Error('Nepotpuna stranica iz programa.');
    if (i===0 && Object.hasOwn(d,'wheels')) {
      if (!Array.isArray(d.wheels)) throw new Error('Nepotpuna lista točkova.');
      tockovi=d.wheels.map(izShopa);
    }
    const vozila = new Map((Array.isArray(d.vehicles) ? d.vehicles : []).map(v=>[v.vehicleId,v]));
    const stranica = [];
    let zadnji = after;
    for (const p of d.items) {
      const id = Number(p?.id);
      if (!Number.isSafeInteger(id) || id <= zadnji || typeof p.available !== 'boolean') {
        throw new Error('Neispravan redoslijed ili stanje dijelova iz programa.');
      }
      zadnji = id;
      const red = mapirajDio(p, baza);
      if (red.vozilo_id && vozila.has(red.vozilo_id)) red.donor = {...red.donor,...vozila.get(red.vozilo_id)};
      stranica.push(red);
    }
    if (Array.isArray(sve)) sve.push(...stranica);
    else sve.dodaj(stranica);
    if (napredak) napredak(sve.length);
    if (d.next === null) {
      if (!sve.length) {
        const provjera = await zahtjev(`${baza}/shop-api/health`, {
          headers: { 'X-Api-Key': kljuc }, signal: AbortSignal.timeout(15000),
        });
        const stanje = provjera.ok && await provjera.json();
        if (!stanje?.ok || stanje.inStock !== 0 || stanje.problems?.length) {
          throw new Error('Prazno stanje nije potvrđeno. Stanje nije mijenjano.');
        }
      }
      if (tockovi) {
        sve.potpuniTockovi=true;
        for (let j=0;j<tockovi.length;j+=STRANA) {
          const dio=tockovi.slice(j,j+STRANA);
          if (Array.isArray(sve)) sve.push(...dio);
          else sve.dodaj(dio);
        }
      }
      return sve;
    }
    if (!Number.isSafeInteger(d.next) || d.next <= after || d.next < zadnji) {
      throw new Error('Neispravan nastavak spiska dijelova.');
    }
    after = d.next;
  }
  throw new Error('Spisak nije završen nakon 400 stranica. Stanje nije mijenjano.');
}

// Sinhronizacije u toku: otpadId → { faza, uradjeno, ukupno, pocela }
export const uToku = new Map();

export async function sinhronizujOtpad(otpadId) {
  if (uToku.has(otpadId)) throw new Error('Sinhronizacija je već u toku.');
  const st = { faza: 'preuzimanje', uradjeno: 0, ukupno: 0, pocela: new Date().toISOString() };
  uToku.set(otpadId, st);
  try { return await sinhronizuj(otpadId, st); } finally { uToku.delete(otpadId); }
}

// Pokrene u pozadini i odmah vrati (stranica ne čeka: veliki program traje i nekoliko minuta)
export function sinhronizujUPozadini(otpadId) {
  if (uToku.has(otpadId)) return false;
  sinhronizujOtpad(otpadId).catch((e) => console.error('Sinhronizacija:', e.message));
  return true;
}

async function sinhronizuj(otpadId, st) {
  const { rows: [o] } = await q(`SELECT id, izvor_url, izvor_kljuc FROM otpadi WHERE id = $1`, [otpadId]);
  if (!o?.izvor_url || !o.izvor_kljuc) throw new Error('Program nije povezan.');
  try {
    const redovi = await povuciSve(o.izvor_url, o.izvor_kljuc, (n) => { st.uradjeno = n; }, fetch, new StraniceUvoza());
    st.faza = 'upis'; st.uradjeno = 0; st.ukupno = redovi.length;
    const rez = await transakcija((db) => uveziDijelove(db, o.id, redovi, {
      izvor: 'program', potpuno: true, potvrdjenoPrazno: !redovi.length, napredak: (i, n) => { st.uradjeno = i; st.ukupno = n; },
    }));
    await q(`UPDATE otpadi SET izvor_zadnje = NOW(), izvor_greska = NULL WHERE id = $1`, [o.id]);
    await potvrdiStanje(o.id);
    return rez;
  } catch (e) {
    await q(`UPDATE otpadi SET izvor_greska = $2 WHERE id = $1`, [o.id, e.message.slice(0, 300)]);
    throw e;
  }
}

let radi = false;
export function pokreniSinhronizaciju() {
  const minuta = parseInt(process.env.SINHRONIZACIJA_MIN || '15', 10);
  const krug = async () => {
    if (radi) return;
    radi = true;
    try {
      const { rows } = await q(`SELECT id, naziv FROM otpadi WHERE (odobren OR ceka_odobrenje) AND izvor_url IS NOT NULL AND izvor_kljuc IS NOT NULL`);
      for (const o of rows) {
        try {
          if (uToku.has(o.id)) continue; // ručno pokrenuta još radi
          const r = await sinhronizujOtpad(o.id);
          if (r.novih || r.prodanih) console.log(`Sinhronizacija ${o.naziv}: +${r.novih} novih, ${r.prodanih} prodano`);
        } catch (e) { console.error(`Sinhronizacija ${o.naziv}:`, e.message); }
      }
    } finally { radi = false; }
  };
  setTimeout(krug, 20000);
  setInterval(krug, minuta * 60000);
}
