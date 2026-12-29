// Uparivanje dijela s generacijom vozila (bez baze, da se može testirati samo s Node-om).
// Program otpada šalje npr. marku "VW", model "Golf 7" i vozilo "Golf 7 (17-20)".
// Katalog ima "Golf VII" (2012–2016) i "Golf VII facelift" (2016–2020) s nazivom iz programa "Golf 7",
// pa se generacija bira po nazivu iz programa i godinama vozila.
import { slugify } from './util.js';

// Skraćenice i drugačiji nazivi marki: "VW" je Volkswagen itd.
export const ALIJASI_MARKI = {
  vw: 'volkswagen', 'volks-wagen': 'volkswagen', folksvagen: 'volkswagen',
  mercedes: 'mercedes-benz', mb: 'mercedes-benz', merc: 'mercedes-benz', 'mercedes-bens': 'mercedes-benz',
  sk: 'skoda', citroen: 'citroen', 'bmw-mini': 'bmw', pezo: 'peugeot', reno: 'renault', sitroen: 'citroen',
  'land-rover-range-rover': 'land-rover', 'range-rover': 'land-rover',
};

// Prvo tačan naziv (da "MG" ne postane "Mazda" i sl.), pa tek onda početak naziva.
export function nadjiMarku(marke, ime) {
  if (!ime) return null;
  let s = slugify(ime);
  if (!s) return null;
  s = ALIJASI_MARKI[s] || s;
  return marke.find((m) => m.slug === s)
    || marke.find((m) => s.startsWith(m.slug + '-') || m.slug.startsWith(s + '-'))
    || marke.find((m) => s.startsWith(m.slug) || m.slug.startsWith(s))
    || null;
}

function godina2(g) {
  const n = Number(g);
  if (!Number.isFinite(n)) return null;
  if (n >= 1000) return n;
  return (n > 50 ? 1900 : 2000) + n;
}

// "Golf 7 (12-17)" → { od: 2012, do: 2017 }; "(17-)" → { od: 2017, do: null }
export function rasponIzVozila(vozilo) {
  const m = String(vozilo || '').match(/\((\d{2}|\d{4})\s*[-–—]\s*(\d{2}|\d{4})?\)/);
  if (!m) return null;
  const od = godina2(m[1]);
  const doG = m[2] ? godina2(m[2]) : null;
  if (doG !== null && doG < od) return null;
  return { od, do: doG };
}

const KRAJ = 9999;
// generacija "do danas" za preklapanje traje do ove godine
const danas = () => new Date().getFullYear();

function sadrzi(g, godina) {
  return godina >= (g.od_god ?? 0) && godina <= (g.do_god ?? KRAJ);
}

// Broj zajedničkih godina (obje granice uključene)
function preklapanje(g, od, doG) {
  const a = Math.max(g.od_god ?? 0, od);
  const b = Math.min(g.do_god ?? danas(), doG ?? danas());
  return b >= a ? b - a + 1 : 0;
}

// Najviše zajedničkih godina, a bar pola raspona vozila; neriješeno → ne pogađaj
function poRasponu(kandidati, raspon) {
  const duzina = (raspon.do ?? danas()) - raspon.od + 1;
  let naj = [], max = Math.ceil(duzina / 2) - 1;
  for (const g of kandidati) {
    const p = preklapanje(g, raspon.od, raspon.do);
    if (p > max) { max = p; naj = [g]; } else if (p === max && p > 0) naj.push(g);
  }
  return naj.length === 1 ? naj[0] : null;
}

// Bira jednu generaciju iz kandidata po rasponu iz naziva vozila ("(12-17)") i/ili godištu.
// Raspon iz programa je jači od godišta: program otpada ima posebne stavke za facelift (restyling).
// Bez dovoljno podataka vraća null (dio ostaje na modelu, ne pogađa se).
export function izaberiPoGodinama(kandidati, { godiste, raspon } = {}) {
  if (!kandidati.length) return null;
  let godina = Number.parseInt(godiste, 10);
  if (raspon && raspon.do !== null) {
    const g = poRasponu(kandidati, raspon);
    if (g) return g;
    // neriješeno: odluči godište ako je unutar raspona
    if (!(godina >= raspon.od && godina <= raspon.do)) return null;
  }
  // "(17-)": poznat je samo početak, to je godina vozila
  if (raspon && raspon.do === null && !Number.isFinite(godina)) godina = raspon.od;
  if (Number.isFinite(godina)) {
    const sGodinom = kandidati.filter((g) => sadrzi(g, godina));
    if (sGodinom.length === 1) return sGodinom[0];
    if (sGodinom.length > 1) {
      // godina na granici dvije generacije: uzmi onu koja je tada počela
      const od = Math.max(...sGodinom.map((g) => g.od_god ?? 0));
      const najnovije = sGodinom.filter((g) => (g.od_god ?? 0) === od);
      return najnovije.length === 1 ? najnovije[0] : null;
    }
    return null;
  }
  // bez godina: samo ako je jedina
  return kandidati.length === 1 && !raspon ? kandidati[0] : null;
}

const kljuc = (markaId, naziv) => `${markaId}|${slugify(naziv)}`;

// Indeks naziva iz programa otpada (generacije.nazivi_izvora) → generacije te marke
export function indeksNaziva(gens) {
  const indeks = new Map();
  for (const g of gens) {
    for (const n of g.nazivi_izvora || []) {
      const k = kljuc(g.marka_id, n);
      if (!indeks.has(k)) indeks.set(k, []);
      indeks.get(k).push(g);
    }
  }
  return indeks;
}

// undefined: naziv nije u katalogu (koristi staro uparivanje); null: jeste, ali godine ne odlučuju
export function nadjiPoNazivuIzvora(indeks, markaId, r) {
  if (!markaId || !indeks) return undefined;
  const nazivi = [r.model, r.generacija].filter(Boolean);
  for (const n of nazivi) {
    const kandidati = indeks.get(kljuc(markaId, n));
    if (!kandidati) continue;
    const g = izaberiPoGodinama(kandidati, { godiste: r.godiste, raspon: rasponIzVozila(r.vozilo) });
    return g ? g.id : null;
  }
  return undefined;
}

// Generacije kataloga koje nose naziv iz programa (prvi naziv koji postoji), ili null
export function kandidatiPoNazivu(indeks, markaId, r) {
  if (!markaId || !indeks) return null;
  for (const n of [r.model, r.generacija].filter(Boolean)) {
    const kandidati = indeks.get(kljuc(markaId, n));
    if (kandidati) return kandidati;
  }
  return null;
}

// Godine programa i kataloga se razlikuju za najviše godinu na oba kraja
// (program "CX-5 (11-15)", katalog "CX-5 KE" 2012–2014: isto vozilo).
const blizu = (g, raspon) => Math.abs(raspon.od - (g.od_god ?? 0)) <= 1
  && Math.abs((raspon.do ?? danas()) - (g.do_god ?? danas())) <= 1;

// Sigurno uparivanje bez ručne potvrde. Program je poslao naziv koji katalog zna za tu marku,
// a izabrana generacija je jedina kandidatkinja čije se godine slažu s rasponom vozila
// (do godinu razlike na početku i na kraju). Godište dijela, ako postoji, ne smije biti
// više od godinu van generacije. Sve ostalo ide u pregled uparivanja.
export function godineSeSlazu(g, kandidati, r) {
  if (!g || !kandidati?.includes(g)) return false;
  const raspon = rasponIzVozila(r.vozilo);
  if (!raspon || !blizu(g, raspon)) return false;
  if (kandidati.filter((k) => blizu(k, raspon)).length !== 1) return false;
  const godina = Number.parseInt(r.godiste, 10);
  return !Number.isFinite(godina) || (godina >= (g.od_god ?? 0) - 1 && godina <= (g.do_god ?? KRAJ) + 1);
}

// Ključ generacije iz kataloga po modelu i nazivu
export const kljucGeneracije = (model, naziv) => `${slugify(model)}|${slugify(naziv)}`;

// Slug nove generacije (postojeće zadržavaju stari slug zbog linkova)
export const slugGeneracije = (naziv, od, doG) => slugify(`${naziv}-${od ?? ''}-${doG ?? 'danas'}`);

// Za stare grupne modele ("Audi A4, S4", "206 / 207 / 208"): u koji novi model se preimenuje.
// Bira novi model s najviše njegovih starih generacija; ostale generacije se prebace.
export function preimenovanjaModela(lista) {
  const broj = new Map();
  for (const r of lista) {
    if (!r.stari) continue;
    const s = `${slugify(r.marka)}|${slugify(r.stari[0])}`;
    if (!broj.has(s)) broj.set(s, new Map());
    const m = broj.get(s);
    m.set(r.model, (m.get(r.model) || 0) + 1);
  }
  const rez = new Map();
  for (const [s, m] of broj) {
    let naj = null, max = 0;
    for (const [model, n] of m) if (n > max) { max = n; naj = model; }
    rez.set(s, naj);
  }
  return rez;
}
