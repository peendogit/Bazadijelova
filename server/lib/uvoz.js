import { oznake as mjereTocka } from '../../tockovi.mjs';
import { zakljucaj, pravila } from './uparivanje.js';
import { ALIJASI_MARKI, izaberiPoGodinama, rasponIzVozila } from './generacije.js';
import { uveziDonore, osvjeziKatalogDonora } from './donori.js';
import { specifikacije, atributi } from './specifikacije.js';
import crypto from 'crypto';
// Uvoz zaliha otpada (iz CSV-a ili preko API-ja).
// Svaki red se upari po "sifra" (šifra dijela u programu otpada): postoji → ažurira, ne postoji → dodaje.
// Sa opcijom "potpuno" svi dijelovi otpada kojih nema u uvozu označe se kao prodani.
import { slugify, normOem } from './util.js';
import { stanjePaketa } from './paket.js';
import { ucitajTipove, nadjiTip } from './tipovi.js';
import { nadjiMarku as nadjiMarkuUKatalogu, indeksNaziva, nadjiPoNazivuIzvora, kandidatiPoNazivu, godineSeSlazu } from './generacije.js';

// Prihvata različite nazive kolona
const ALIASI = {
  ...Object.fromEntries(['tocak',...Object.keys(mjereTocka)].map(k=>[k,[k]])),
  model_izvora: ['model_izvora'], tip_izvora: ['tip_izvora'], kw: ['kw','power'], ccm: ['ccm','displacement'], kod_motora: ['kod_motora','engineCode'],
  strana_dijela: ['strana_dijela','strana','side'], drugi_oem: ['drugi_oem','catalog2'], vozilo: ['vozilo','vehicle'],
  interna_sifra: ['interna_sifra','sifra_u_otpadu','internal','internal_code'],
  kod_boje: ['kod_boje','boja','color_code','colorCode','paintCode'],
  mjenjac: ['mjenjac','menjac','gearbox'], broj_brzina: ['broj_brzina','brzine','gears'],
  kod_mjenjaca: ['kod_mjenjaca','kod_menjaca','gearbox_code','gearboxCode'],
  karoserija: ['karoserija','body'], pogon: ['pogon','drive'],
  euro_norma: ['euro_norma','euroNorm','euroStandard','euro'],
  sifra: ['sifra', 'šifra', 'id', 'sku', 'artikal', 'external_id'],
  naziv: ['naziv', 'dio', 'naziv_dijela', 'name', 'title'],
  oem: ['oem', 'oem_broj', 'kataloski_broj', 'kataloški_broj', 'part_number'],
  marka: ['marka', 'proizvodjac', 'proizvođač', 'make'],
  model: ['model'],
  generacija: ['generacija', 'serija', 'tip', 'kod'],
  godiste: ['godiste', 'godište', 'godina', 'year'],
  kategorija: ['kategorija', 'grupa', 'category'],
  km: ['km', 'kilometraza', 'kilometraža', 'mileage'],
  cijena: ['cijena', 'cijena_km', 'cena', 'price'],
  kolicina: ['kolicina', 'količina', 'kom', 'qty'],
  slike: ['slike', 'slika', 'images', 'image'],
  opis: ['opis', 'napomena', 'description'],
  motor: ['motor', 'engine'],
  gorivo: ['gorivo', 'fuel'],
  vin: ['vin', 'sasija', 'šasija', 'broj_sasije'],
  tip: ['tip', 'tip_dijela', 'vrsta', 'type'],
  tezina: ['tezina', 'težina', 'kg', 'weight'],
};

function normalizujRed(red) {
  const kljucevi = Object.fromEntries(Object.keys(red).map((k) => [slugify(k).replace(/-/g, '_'), k]));
  const izlaz = {};
  for (const [polje, imena] of Object.entries(ALIASI)) {
    for (const ime of imena) {
      const k = kljucevi[slugify(ime).replace(/-/g, '_')];
      if (k !== undefined && red[k] !== undefined && red[k] !== null && String(red[k]).trim() !== '') {
        izlaz[polje] = Array.isArray(red[k]) ? red[k] : String(red[k]).trim();
        break;
      }
    }
  }
  return izlaz;
}

// Jednostavan CSV parser: zarez ili tačka-zarez, navodnici, BOM
export function parsirajCsv(tekst) {
  tekst = tekst.replace(/^﻿/, '');
  const prvaLinija = tekst.split(/\r?\n/, 1)[0] || '';
  const sep = (prvaLinija.match(/;/g) || []).length > (prvaLinija.match(/,/g) || []).length ? ';' : ',';
  const redovi = [];
  let polje = '', red = [], uNavodnicima = false;
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst[i];
    if (uNavodnicima) {
      if (c === '"' && tekst[i + 1] === '"') { polje += '"'; i++; }
      else if (c === '"') uNavodnicima = false;
      else polje += c;
    } else if (c === '"') uNavodnicima = true;
    else if (c === sep) { red.push(polje); polje = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && tekst[i + 1] === '\n') i++;
      red.push(polje); polje = '';
      if (red.some((p) => p.trim() !== '')) redovi.push(red);
      red = [];
    } else polje += c;
  }
  red.push(polje);
  if (red.some((p) => p.trim() !== '')) redovi.push(red);
  if (redovi.length < 2) return [];
  const zaglavlje = redovi[0].map((h) => h.trim());
  return redovi.slice(1).map((r) => Object.fromEntries(zaglavlje.map((h, i) => [h, r[i] ?? ''])));
}

async function ucitajKatalog(db) {
  // redom, ne paralelno: unutar transakcije je jedna konekcija
  const { rows: marke } = await db.query('SELECT id, naziv, slug FROM marke');
  const { rows: gens } = await db.query(`SELECT g.id, g.naziv, g.kod, g.od_god, g.do_god, g.nazivi_izvora, g.arhivirana, mo.naziv model, mo.marka_id
              FROM generacije g JOIN modeli mo ON mo.id = g.model_id`);
  const { rows: kats } = await db.query('SELECT id, naziv, slug FROM kategorije');
  return { marke, gens, kats };
}

function nadjiMarku(kat, ime) {
  return nadjiMarkuUKatalogu(kat.marke, ime);
}

function nadjiGeneraciju(kat, markaId, r) {
  if (!markaId) return null;
  // Prvo naziv iz programa otpada ("Golf 7") i godine vozila ("(17-20)" → Golf VII facelift)
  const poNazivu = nadjiPoNazivuIzvora(kat.nazivi, markaId, r);
  if (poNazivu !== undefined) return poNazivu;
  const godina = parseInt(r.godiste, 10);
  let kandidati = kat.gens.filter((g) => g.marka_id === markaId);
  if (!r.model && !r.generacija) return null;
  const tekst = slugify(`${r.model || ''} ${r.generacija || ''}`);
  if (r.generacija) {
    const kod = String(r.generacija).toUpperCase();
    const poKodu = kandidati.filter((g) => g.kod === kod || slugify(g.naziv) === slugify(r.generacija));
    if (poKodu.length === 1) return poKodu[0].id;
    if (poKodu.length > 1) kandidati = poKodu;
  }
  if (r.model) {
    const m = slugify(r.model);
    const poModelu = kandidati.filter((g) => {
      const sm = slugify(g.model);
      return sm === m || sm.includes(m) || m.includes(sm) || slugify(g.naziv).includes(m);
    });
    if (poModelu.length) kandidati = poModelu;
    else return null;
  }
  if (Number.isFinite(godina)) {
    const poGodini = kandidati.filter((g) => godina >= (g.od_god ?? 0) && godina <= (g.do_god ?? 9999));
    if (poGodini.length) kandidati = poGodini;
  }
  if (kandidati.length === 1) return kandidati[0].id;
  // više kandidata: uzmi onaj čiji naziv sadrži tekst iz uvoza, inače ne pogađaj
  const tacan = kandidati.find((g) => tekst && tekst.includes(slugify(g.naziv)));
  return tacan ? tacan.id : null;
}

function nadjiKategoriju(kat, ime, naziv) {
  const ostalo = kat.kats.find((k) => k.slug === 'ostalo');
  const s = slugify(ime || '');
  if (s) {
    const k = kat.kats.find((k) => k.slug === s || slugify(k.naziv) === s || slugify(k.naziv).startsWith(s));
    if (k) return k.id;
  }
  // pogodi po nazivu dijela
  const n = slugify(naziv || '');
  const pravila = [
    ['motor', /motor|glava|turbin|alternator|anlaser|elektropokret|zamajac|kartera|usisn/],
    ['mjenjac', /mjenjac|menjac|kvacil|poluosovin|diferencijal/],
    ['svjetla', /far|stop-svjet|stop-lamp|svjetl|magljenk|migavac/],
    ['karoserija', /hauba|branik|vrata|blatobran|gepek|krov|prag|maska/],
    ['unutrasnjost', /sjedist|volan|tabla|tapacir|tepih|naslon/],
    ['elektrika', /ecu|kompjuter|modul|radio|navigacij|prekidac|instrument|senzor|kabl/],
    ['ovjes', /amortizer|vilica|letva|glavcin|opruga|stabilizator|ramenjac/],
    ['kocnice', /kocn|abs|klijest|disk|servo/],
    ['hladjenje', /hladnjak|klim|ventilator|termostat|pumpa-vode/],
    ['izduv', /dpf|katalizator|auspuh|lonac|egr|izduv/],
    ['gorivo', /brizgalj|pumpa-vis|rezervoar|pumpa-gor|injektor/],
    ['felge', /felg|guma|tocak/],
    ['stakla', /retrovizor|staklo|sofersajbn|podizac/],
  ];
  for (const [slug, re] of pravila) {
    if (re.test(n)) {
      const k = kat.kats.find((k) => k.slug === slug);
      if (k) return k.id;
    }
  }
  return ostalo ? ostalo.id : null;
}

function broj(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export async function uveziDijelove(db, otpadId, redovi, { izvor = 'csv', potpuno = false, potvrdjenoPrazno = false, napredak } = {}) {
  await zakljucaj(db, otpadId);
  const mapa = await pravila(db, otpadId);
  const kat = await ucitajKatalog(db);
  const generacije = new Map(kat.gens.map(g => [g.id,g]));
  const dopuna = [];
  const donori = await uveziDonore(db, otpadId, redovi.vozila?.values() ?? redovi);
  // Ranije potvrđeni izuzeci i dalje se pronalaze po ID-u.
  kat.gens = kat.gens.filter(g=>!g.arhivirana);
  kat.nazivi = indeksNaziva(kat.gens);
  const tipovi = await ucitajTipove(db);
  const rez = { novih: 0, azuriranih: 0, nepromijenjenih: 0, prodanih: 0, gresaka: 0, preko_limita: 0, greske: [] };
  // Besplatni paket: ograničen broj aktivnih dijelova
  const paket = await stanjePaketa(otpadId, db);
  let slobodno = paket.slobodno;
  const aktivneSifre = new Set();
  async function* saOtiscima() {
    let i = 0;
    const poStranicama = !Array.isArray(redovi);
    for (const paketRedova of poStranicama ? redovi.stranice() : [redovi]) {
      // Shop ima stabilnu šifru za svaki red. U memoriji je samo tekuća stranica.
      const { rows } = await db.query(
        `SELECT id, izvor_vozila, auto_gen, auto_marka, sigurnost, rucno_vozilo, vanjska_sifra,
          donor_id, uvoz_otisak, status, prodan_na_sajtu, spec FROM dijelovi
          WHERE otpad_id=$1 AND vanjska_sifra ${poStranicama ? '= ANY($2::text[])' : 'IS NOT NULL'}`,
        poStranicama ? [otpadId,paketRedova.map(r=>r.sifra)] : [otpadId]);
      const otisci = new Map(rows.map(p=>[p.vanjska_sifra,p]));
      if (!potpuno && !paket.pro) {
        for (const dio of rows) if (dio.status === 'aktivan') aktivneSifre.add(dio.vanjska_sifra);
      }
      for (const red of paketRedova) yield [i++,red,otisci];
    }
  }
  if (potpuno && !paket.pro) {
    // Cijelo stanje stiže u uvozu: limit se računa samo na dijelove iz uvoza + ručno unesene (bez šifre)
    const { rows: [{ n }] } = await db.query(
      `SELECT COUNT(*)::int n FROM dijelovi WHERE otpad_id = $1 AND status = 'aktivan' AND vanjska_sifra IS NULL`, [otpadId]);
    slobodno = Math.max(0, paket.limit - n);

  }
  const videneSifre = new Set();
  // Broji oglase prije ograničenja paketa i lokalnih prodaja, ne broj komada.
  const stanje = izvor === 'program' && potpuno
    ? { dijelovi: 0, tockovi: redovi.potpuniTockovi ? 0 : null } : null;

  for await (const [i, sirovo, otisci] of saOtiscima()) {
    if (napredak && i % 1000 === 0) napredak(i, redovi.length);
    const r = normalizujRed(sirovo || {});
    const brojReda = i + 2; // +1 zaglavlje, +1 jer redovi počinju od 1
    // Svi pozivaoci upisuju u transakciji. Prekini prije označavanja odsutnih dijelova.
    if (potpuno && !r.naziv) {
      throw Object.assign(new Error(`Red ${brojReda}: nema naziva dijela. Cijeli uvoz je poništen.`), { status: 400 });
    }
    if (!r.naziv) { rez.gresaka++; rez.greske.push(`Red ${brojReda}: nema naziva dijela`); continue; }
    const cijena = broj(r.cijena) ?? 0; // bez cijene = "cijena na upit"

    const sifra = r.sifra || r.interna_sifra || `${normOem(r.oem)}-${slugify(r.naziv)}`.slice(0, 120);
    if (potpuno && videneSifre.has(sifra)) {
      throw Object.assign(new Error(`Red ${brojReda}: ponovljena šifra dijela. Uvoz je poništen.`), { status: 400 });
    }
    const marka = nadjiMarku(kat, r.marka);
    const donor = donori.get(String(sirovo.vozilo_id ?? sirovo.vehicleId ?? "").trim()) ?? null;
    const opisVozila = [r.marka,r.model || r.model_izvora,r.vozilo,r.generacija === r.tip ? null : r.generacija]
      .filter((x,i,a) => x && a.indexOf(x) === i).join(' · ');
    const izvorVozila = opisVozila ? 'm:' + opisVozila.slice(0,400) : donor ? 'bez' : null;
    const autoGen = nadjiGeneraciju(kat, marka?.id, r);
    const g = generacije.get(autoGen);
    const slug = slugify(r.marka || '');
    const poNazivu = g && nadjiPoNazivuIzvora(kat.nazivi,marka.id,r) === autoGen;
    // Godine: godište unutar generacije, ili naziv iz programa s rasponom koji se razlikuje najviše godinu.
    const pouzdano = g && (ALIJASI_MARKI[slug] || slug) === marka.slug &&
      (poNazivu || [g.naziv,g.kod].some(x => x && slugify(x) === slugify(r.generacija || r.model || ''))) &&
      ((!r.godiste || (+r.godiste >= (g.od_god || 0) && +r.godiste <= (g.do_god || 9999))) ||
       (poNazivu && godineSeSlazu(g, kandidatiPoNazivu(kat.nazivi,marka.id,r), r)));
    const sigurnost = autoGen ? (pouzdano ? 'visoka' : 'srednja') : 'niska';
    const izbor = generacije.get(mapa.get('v:' + donor) ?? mapa.get(izvorVozila));
    const genId = izbor?.id ?? (pouzdano ? autoGen : null);
    const autoMarka = marka?.id ?? null;
    const tip = (r.tip && nadjiTip(tipovi, r.tip)) || nadjiTip(tipovi, r.naziv);
    const katId = r.kategorija || !tip?.kategorija_id ? nadjiKategoriju(kat, r.kategorija, r.naziv) : tip.kategorija_id;
    const kolicina = Math.max(0, Math.round(broj(r.kolicina) ?? 1));
    if (stanje && kolicina > 0) {
      if (!r.tocak) stanje.dijelovi++;
      else if (stanje.tockovi !== null) stanje.tockovi++;
    }
    if (kolicina > 0 && !otisci.get(sifra)?.prodan_na_sajtu && !aktivneSifre.has(sifra)) {
      if (slobodno <= 0) { rez.preko_limita++; continue; }
      slobodno--;
      aktivneSifre.add(sifra);
    }
    videneSifre.add(sifra);
    const slike = Array.isArray(r.slike)
      ? r.slike
      : String(r.slike || '').split(/[|\s,]+/).filter((u) => /^https?:\/\//.test(u));

    const parametri = [otpadId, sifra, izbor?.marka_id ?? autoMarka, genId, katId, r.naziv, r.oem || null, normOem(r.oem) || null,
       null, broj(r.km), broj(r.godiste), r.motor || null, r.gorivo || null, r.vin || null,
       cijena, kolicina, slike, r.opis || null, kolicina > 0 ? 'aktivan' : 'prodan', tip?.id || null, broj(r.tezina)];
    // Zadrži format starog otiska bez dodjeljivanja ocjene dijelu.
    const modelIzvora = pouzdano ? null : r.model || null;
    const podaciZaOtisak = [...parametri];
    if (r.tocak) podaciZaOtisak.push(r.tocak,...Object.keys(mjereTocka).map(k=>r[k]));
    podaciZaOtisak[8] = 'B';
    if (modelIzvora) podaciZaOtisak.push(modelIzvora);
    const otisak = crypto.createHash('sha1').update(JSON.stringify(podaciZaOtisak)).digest('base64').slice(0, 22);
    const bilo = otisci.get(sifra);
    const spec = specifikacije(r, izvor);
    if (!marka && r.marka) spec.marka_izvora = r.marka;
    if (bilo && bilo.rucno_vozilo === !!izbor && bilo.donor_id === donor && bilo.uvoz_otisak === otisak && atributi.every(k => bilo.spec?.[k] === spec[k]) &&
        (kolicina > 0 && !bilo.prodan_na_sajtu ? bilo.status === 'aktivan' : bilo.status === 'prodan')) {
      if (bilo.izvor_vozila !== izvorVozila || bilo.auto_gen !== autoGen || bilo.auto_marka !== autoMarka || bilo.sigurnost !== sigurnost)
        dopuna.push({id:bilo.id,izvor:izvorVozila,gen:autoGen,marka:autoMarka,sigurnost});
      rez.nepromijenjenih++;
      continue;
    }
    const { rows: [red] } = await db.query(
      `INSERT INTO dijelovi (otpad_id, vanjska_sifra, marka_id, generacija_id, kategorija_id, naziv, oem, oem_norm,
         stanje, km, godiste, motor, gorivo, vin_donora, cijena_km, kolicina, slike, opis, status, tip_id, tezina_kg, uvoz_otisak, model_izvora, spec, donor_id, izvor_vozila, auto_gen, auto_marka, sigurnost, rucno_vozilo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30)
       ON CONFLICT (otpad_id, vanjska_sifra) DO UPDATE SET
         marka_id = EXCLUDED.marka_id, generacija_id = EXCLUDED.generacija_id, kategorija_id = EXCLUDED.kategorija_id,
         naziv = EXCLUDED.naziv, oem = EXCLUDED.oem, oem_norm = EXCLUDED.oem_norm,
         km = EXCLUDED.km, godiste = EXCLUDED.godiste, motor = EXCLUDED.motor, gorivo = EXCLUDED.gorivo,
         vin_donora = EXCLUDED.vin_donora, cijena_km = EXCLUDED.cijena_km, kolicina = EXCLUDED.kolicina,
         slike = CASE WHEN array_length(EXCLUDED.slike, 1) > 0 THEN EXCLUDED.slike ELSE dijelovi.slike END,
         opis = EXCLUDED.opis, tip_id = EXCLUDED.tip_id,
         tezina_kg = COALESCE(EXCLUDED.tezina_kg, dijelovi.tezina_kg),
         status = CASE WHEN dijelovi.prodan_na_sajtu THEN 'prodan' ELSE EXCLUDED.status END,
         uvoz_otisak = EXCLUDED.uvoz_otisak, model_izvora = EXCLUDED.model_izvora, spec = EXCLUDED.spec, donor_id = EXCLUDED.donor_id,
         izvor_vozila=EXCLUDED.izvor_vozila, auto_gen=EXCLUDED.auto_gen, auto_marka=EXCLUDED.auto_marka,
         sigurnost=EXCLUDED.sigurnost, rucno_vozilo=EXCLUDED.rucno_vozilo,
         azuriran = NOW()
       RETURNING (xmax = 0) AS nov`,
      [...parametri, otisak, modelIzvora, JSON.stringify(spec), donor, izvorVozila, autoGen, autoMarka, sigurnost, !!izbor]
    );
    red.nov ? rez.novih++ : rez.azuriranih++;
  }

  // Dopuni stare oglase bez pojedinačnih upita i promjene datuma objave.
  for (let i=0; i<dopuna.length; i+=5000) {
    await db.query(`UPDATE dijelovi d SET izvor_vozila=x.izvor,auto_gen=x.gen,auto_marka=x.marka,sigurnost=x.sigurnost
      FROM jsonb_to_recordset($1::jsonb) AS x(id int,izvor text,gen int,marka int,sigurnost text)
      WHERE d.id=x.id AND d.otpad_id=$2`,[JSON.stringify(dopuna.slice(i,i+5000)),otpadId]);
  }
  if (potpuno && (videneSifre.size || potvrdjenoPrazno)) {
    const { rowCount } = await db.query(
      `UPDATE dijelovi SET status = 'prodan', kolicina = 0, uvoz_otisak = NULL, azuriran = NOW()
       WHERE otpad_id = $1 AND (status = 'aktivan' OR kolicina > 0) AND vanjska_sifra IS NOT NULL AND NOT (vanjska_sifra = ANY($2::text[]))
         AND ($3::boolean OR vanjska_sifra NOT LIKE 'wheel:%')`,
      [otpadId, [...videneSifre], izvor !== 'program' || !!redovi.potpuniTockovi]
    );
    rez.prodanih = rowCount;
  }

  // I prodani dijelovi ulaze u pregled. Ponovo provjeri njihove izvorne nazive
  // čak i kad u trenutnoj pošiljci nema dijela s istim godištem.
  const { rows: izvori } = await db.query(`SELECT DISTINCT izvor_vozila FROM dijelovi
    WHERE otpad_id=$1 AND generacija_id IS NULL AND NOT rucno_vozilo
      AND izvor_vozila IS NOT NULL AND auto_gen IS NOT NULL`, [otpadId]);
  const pouzdani = [];
  for (const {izvor_vozila: naziv} of izvori) {
    const [ime,model,vozilo,...ostalo] = naziv.slice(2).split(' · ');
    const raspon = rasponIzVozila(vozilo);
    if (!raspon?.do || ostalo.length || slugify(vozilo.split('(')[0]) !== slugify(model)) continue;
    const slug = slugify(ime);
    const marka = kat.marke.find(m => m.slug === (ALIJASI_MARKI[slug] || slug));
    if (!marka) continue;
    const kandidati = kandidatiPoNazivu(kat.nazivi,marka.id,{model}) ||
      kat.gens.filter(g => g.marka_id === marka.id && slugify(g.naziv) === slugify(model));
    let g = kandidati.find(g => godineSeSlazu(g, kandidati, {vozilo}));
    // Program ponekad produži raspon do facelifta. Traži isti puni naziv
    // i kod generacije, jedinstven izbor po godinama i većinu raspona.
    if (!g) {
      const izbor = izaberiPoGodinama(kandidati, {raspon});
      if (izbor?.kod && /[a-z]/i.test(izbor.kod) && /[0-9]/.test(izbor.kod)
          && slugify(izbor.naziv) === slugify(model)
          && slugify(model).split('-').includes(slugify(izbor.kod))
          && Math.abs(izbor.od_god - raspon.od) <= 1
          && Math.abs(izbor.do_god - raspon.do) <= 2
          && 2 * (Math.min(izbor.do_god,raspon.do) - Math.max(izbor.od_god,raspon.od) + 1)
            > raspon.do - raspon.od + 1) g = izbor;
    }
    if (g) pouzdani.push({naziv,gen:g.id,marka:marka.id,od:g.od_god,kraj:g.do_god});
  }
  // Kod odstupanja godišta traži potvrdu sa istog donora, bez sukoba
  // s drugim dijelovima tog vozila. Sam naziv grupe nije dovoljan.
  rez.potvrdjeno = 0;
  if (izvori.length) {
    const { rowCount } = await db.query(
      `WITH sigurni AS (
         SELECT DISTINCT izvor_vozila naziv,auto_gen gen,godiste,NULL::int marka,NULL::int od,NULL::int kraj
         FROM dijelovi WHERE otpad_id=$1 AND sigurnost='visoka' AND NOT rucno_vozilo AND auto_gen IS NOT NULL
         UNION ALL
         SELECT naziv,gen,NULL,marka,od,kraj FROM jsonb_to_recordset($2::jsonb)
           AS x(naziv text,gen int,marka int,od int,kraj int)
       )
       UPDATE dijelovi d SET generacija_id=d.auto_gen, sigurnost='visoka', marka_id=mo.marka_id
       FROM sigurni s JOIN generacije g ON g.id=s.gen JOIN modeli mo ON mo.id=g.model_id
       WHERE d.otpad_id=$1 AND d.generacija_id IS NULL AND NOT d.rucno_vozilo
         AND d.auto_gen=s.gen AND d.izvor_vozila=s.naziv AND NOT g.arhivirana
         AND (d.auto_marka IS NULL OR d.auto_marka=mo.marka_id)
         AND ((s.od IS NULL AND d.godiste IS NOT DISTINCT FROM s.godiste
             -- Odstupanje potvrđeno po donoru ne prenosi se na druga vozila.
             AND (s.godiste IS NULL OR s.godiste BETWEEN coalesce(g.od_god,0)-1 AND coalesce(g.do_god,9999)+1))
           OR (s.marka=mo.marka_id AND (NULLIF(d.godiste,0) IS NULL
             OR d.godiste BETWEEN s.od-1 AND s.kraj+1
             OR (d.donor_id IS NOT NULL AND EXISTS (
               SELECT 1 FROM dijelovi v
               WHERE v.otpad_id=d.otpad_id AND v.donor_id=d.donor_id
               GROUP BY v.donor_id
               HAVING bool_or(v.izvor_vozila=d.izvor_vozila AND v.sigurnost='visoka'
                 AND v.generacija_id=d.auto_gen AND v.auto_gen=d.auto_gen)
                 AND bool_and(NOT v.rucno_vozilo
                   AND (v.generacija_id IS NULL OR v.generacija_id=d.auto_gen)
                   AND (v.auto_gen IS NULL OR v.auto_gen=d.auto_gen))
             )))))
         AND NOT EXISTS (SELECT FROM pravila_vozila p WHERE p.otpad_id=d.otpad_id
           AND p.kljuc IN (d.izvor_vozila, 'v:' || d.donor_id))`,
      [otpadId,JSON.stringify(pouzdani)]);
    rez.potvrdjeno = rowCount;
  }

  if (rez.novih || rez.azuriranih || rez.prodanih || dopuna.length || rez.potvrdjeno) await osvjeziKatalogDonora(db,otpadId);
  if (rez.preko_limita) rez.greske.unshift(`${rez.preko_limita} dijelova nije dodano: dostignut limit besplatnog paketa (${paket.limit}).`);
  rez.greske = rez.greske.slice(0, 50);
  await db.query(
    `INSERT INTO uvozi (otpad_id, izvor, novih, azuriranih, prodanih, gresaka, greske, stanje_programa) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [otpadId, izvor, rez.novih, rez.azuriranih, rez.prodanih, rez.gresaka, rez.greske, stanje]
  );
  return rez;
}
