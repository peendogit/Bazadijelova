import { mjeriPretragu } from '../lib/nadzor.js';
import { bezKvacica, izvorModela, opisDijela, katalogUslov } from '../lib/indeksi-pretrage.js';
import { vozilaZaFelnu, opcije as opcijeTockova, ponuda as ponudaTockova } from '../lib/tockovi.js';
import { vrste as vrsteTockova } from '../../tockovi.mjs';
import { ponudaVozila, opcijeDonora } from '../lib/donori.js';
import { upitModela } from '../../model.mjs';
import { procitajInternetId } from '../../internet-id.mjs';
import { izOpisa, atributi } from '../lib/specifikacije.js';
// Javni API: katalog, pretraga dijelova, otpadi
import { Router } from 'express';
import { q } from '../db/index.js';
import { asyncH, int, slugify, normOem, KURS_EUR } from '../lib/util.js';
import { POSTAVKE } from '../lib/paket.js';
import { opcionalno } from '../lib/auth.js';
import { izracunaj, cjenovnik, opcije, TEZINA } from '../lib/postarina.js';
import { ukljucen as tgUkljucen } from '../lib/telegram.js';
import { VIDLJIV, ZIV, ZIVO_SATI, SAMO_ZIVI } from '../lib/zivo.js';
import { zabiljezi, oemIzTeksta, tipIzTeksta } from '../lib/potraznja.js';
import { normTip } from '../lib/javni-tipovi.js';

const r = Router();
r.use(mjeriPretragu);
r.get('/tockovi/opcije', asyncH(async (req,res)=>{
  if (typeof req.query.tocak!=='string' || !Object.hasOwn(vrsteTockova,req.query.tocak)) return res.status(400).json({greska:'Nepoznata vrsta točka.'});
  res.json(await opcijeTockova({query:q},req.query.tocak));
}));
r.get('/tockovi', asyncH(async (req,res)=>res.json(await ponudaTockova({query:q},req.query))));
r.get('/donori', asyncH(async (req, res) => {
  const rows = await ponudaVozila({ query: q }, null, int(req.query.prije), String(req.query.q || '').trim().slice(0,100), String(req.query.marka || '').slice(0,100));
  res.json({ ukupno: rows[0]?.ukupno || 0, vozila: rows.slice(0,24), dalje: rows.length > 24 ? rows[23].id : null });
}));

r.get('/donori/opcije', asyncH(async (_req,res) => res.json(await opcijeDonora({query:q}))));
r.get('/donori/:id', asyncH(async (req, res) => {
  const [v] = await ponudaVozila({ query: q }, int(req.params.id,0), null, '');
  if (!v) return res.status(404).json({ greska: 'Vozilo nije u ponudi.' });
  res.json(v);
}));


const AKTIVAN = `d.status = 'aktivan' AND d.kolicina > 0`;
// Izvorni tip dijela (ili naziv kad ga nema) za poređenje s javni_tipovi.nazivi; indeks je u schema.sql
const TIP_DIJELA = normTip("COALESCE(NULLIF(d.spec->>'tip_izvora', ''), d.naziv)");

// ---------- Katalog ----------

// Izbor vozila bez brojanja oglasa za svaku generaciju.
r.get('/vozila', asyncH(async (_req, res) => {
  const { rows } = await q(`
    SELECT m.slug, m.naziv marka, mo.naziv model, g.id, g.naziv, g.od_god AS od, g.do_god AS "do"
    FROM marke m LEFT JOIN modeli mo ON mo.marka_id = m.id
    LEFT JOIN generacije g ON g.model_id = mo.id AND NOT g.arhivirana
    ORDER BY m.naziv, mo.naziv, g.od_god DESC`);
  res.json(rows);
}));

r.get('/marke', asyncH(async (_req, res) => {
  const { rows } = await q(`
    SELECT m.id, m.naziv, m.slug,
      (SELECT COUNT(*)::int FROM dijelovi d JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()}
       WHERE d.marka_id = m.id AND ${AKTIVAN}) AS broj
    FROM marke m ORDER BY m.naziv`);
  res.json(rows);
}));

// Stranica marke: modeli grupisani, svaka generacija sa brojem dijelova (dostupno / nema na stanju)
r.get('/marke/:slug', asyncH(async (req, res) => {
  const { rows: [marka] } = await q(`SELECT id, naziv, slug FROM marke WHERE slug = $1`, [req.params.slug]);
  if (!marka) return res.status(404).json({ greska: 'Marka ne postoji.' });
  const { rows: modeli } = await q(`
    SELECT mo.id, mo.naziv, mo.slug,
      COALESCE(json_agg(json_build_object(
        'id', g.id, 'naziv', g.naziv, 'kod', g.kod, 'od', g.od_god, 'do', g.do_god, 'slug', g.slug,
        'broj', (SELECT COUNT(*)::int FROM dijelovi d JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()}
                 WHERE d.generacija_id = g.id AND ${AKTIVAN})
      ) ORDER BY g.od_god DESC) FILTER (WHERE g.id IS NOT NULL), '[]') AS generacije
    FROM modeli mo LEFT JOIN generacije g ON g.model_id = mo.id AND NOT g.arhivirana
    WHERE mo.marka_id = $1
    GROUP BY mo.id ORDER BY mo.naziv`, [marka.id]);
  res.json({ ...marka, modeli });
}));

r.get('/tipovi', asyncH(async (_req, res) => {
  const { rows } = await q('SELECT id, naziv, nazivi FROM javni_tipovi ORDER BY naziv', []);
  res.json(rows);
}));

// Poštarina za stavke iz korpe: { stavke: [id...] } → po otpadu: težina i cijena svake pošte
r.post('/postarina', asyncH(async (req, res) => {
  const ids = [...new Set((req.body?.stavke || []).map((x) => int(x)).filter(Boolean))].slice(0, 100);
  res.json(ids.length ? (await izracunaj(ids)).map(({ tezina_kg, ...ponuda }) => ponuda) : []);
}));

r.get('/kategorije', asyncH(async (_req, res) => {
  const { rows } = await q(`SELECT id, naziv, slug, ikona FROM kategorije ORDER BY redoslijed`);
  res.json(rows);
}));

// Generacija: podaci + kategorije sa brojem dijelova
r.get('/generacije/:id', asyncH(async (req, res) => {
  const { rows: [g] } = await q(`
    SELECT g.id, g.naziv, g.kod, g.od_god, g.do_god, mo.naziv model, mo.slug model_slug,
           m.naziv marka, m.slug marka_slug, m.id marka_id
    FROM generacije g JOIN modeli mo ON mo.id = g.model_id JOIN marke m ON m.id = mo.marka_id
    WHERE g.id = $1`, [int(req.params.id)]);
  if (!g) return res.status(404).json({ greska: 'Generacija ne postoji.' });
  const { rows: kategorije } = await q(`
    SELECT k.id, k.naziv, k.slug, k.ikona,
      (SELECT COUNT(*)::int FROM dijelovi d JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()}
       WHERE d.generacija_id = $1 AND d.kategorija_id = k.id AND ${AKTIVAN}) broj
    FROM kategorije k ORDER BY k.redoslijed`, [g.id]);
  res.json({ ...g, kategorije, ukupno: kategorije.reduce((s, k) => s + k.broj, 0) });
}));

// ---------- Dijelovi ----------

const POLJA_LISTE = `
  d.id, d.spec->>'interna_sifra' interna_sifra, d.naziv, d.oem, d.km, d.godiste, d.motor, d.gorivo, d.cijena_km, d.kolicina, d.status,
  d.slike[1] AS slika, d.slike, COALESCE(m.naziv,d.spec->>'marka_izvora') marka, COALESCE(mo.naziv,d.model_izvora) model, g.naziv generacija, g.id generacija_id, g.od_god, g.do_god, CASE WHEN NOT d.rucno_vozilo THEN d.spec->>'vozilo' END vozilo_izvora,
  k.naziv kategorija, o.id otpad_id, o.naziv otpad, o.slug otpad_slug, o.grad, o.stanje_potvrdjeno`;

const SPOJEVI = `
  FROM dijelovi d
  JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()}
  LEFT JOIN marke m ON m.id = d.marka_id
  LEFT JOIN generacije g ON g.id = d.generacija_id
  LEFT JOIN modeli mo ON mo.id = g.model_id
  LEFT JOIN kategorije k ON k.id = d.kategorija_id`;

// Riječi koje znače isto u slobodnoj pretrazi (bez kvačica). Svaka riječ traži bilo koju iz svoje grupe.
// Cijeli nazivi tipova i njihovi zamjenski nazivi su u javni_tipovi (db/sinonimi-tipova.js).
const sinonimi = [
  ['far','farovi','prednje svjetlo','prednje svetlo','reflektor'], ['retrovizor','retrovizori','ogledalo','ogledala','spigl'],
  ['branik','branici','odbojnik','bamper'], ['hauba','poklopac motora','kapa motora'],
  ['lijevi','lijeva','lijevo','levi','leva','levo'], ['desni','desna','desno'],
  ['prednji','prednja','prednje'], ['zadnji','zadnja','zadnje','straznji','straznja','straznje'],
  ['mjenjac','menjac','getriba'], ['svjetlo','svetlo','svjetla','svetla'], ['vw','volkswagen'],
  ['anlaser','alnaser','anlasser','anlazer','elektropokretac','starter'], ['alternator','dinamo'],
  ['brizgaljka','brizgaljke','dizna','dizne','injektor','injektori','brizgalica'],
  ['turbina','turbo','turbopunjac','turbokompresor'], ['interkuler','intercooler','interkuller'],
  ['hladnjak','ladnjak','radijator'], ['maglenka','magljenka','maglenke','magljenke','svjetlo za maglu','svetlo za maglu'],
  ['zmigavac','migavac','zmigavci','migavci','blinker','pokazivac smjera','pokazivac pravca'],
  ['stop','stop svjetlo','stop svetlo','stop lampa','zadnje svjetlo','zadnje svetlo'],
  ['lampa','lampe','far','svjetlo','svetlo','stop'],
  ['sofersajbna','sofersajba','vjetrobran','vetrobran','prednje staklo','prednja sajba'],
  ['kvacilo','kvacila','kuplung','spojka'], ['zamajac','dvomaseni','dvomasa'],
  ['sjediste','sjedista','sediste','sedista','sjedalo','sedalo'],
  ['klijesta','kljesta','klesta'], ['kocioni','kocni','kocnice','kocnica'],
  ['cijev','cijevi','cev','cevi'], ['crijevo','crijeva','crevo','creva'], ['mjerac','merac'],
  ['tapacir','tapacirung','obloga'], ['felga','felge','felna','felne','naplatak'], ['guma','gume','pneumatik'],
  ['akumulator','baterija','akumlator'], ['kardan','kardansko','kardanska'], ['blatobran','blatobrani','krilo'],
  ['kilometar sat','instrumenti','brzinomjer','brzinomer'], ['armatura','instrument tabla','armaturna'],
  ['airbag','erbag','airbeg','zracni jastuk','vazdusni jastuk'], ['grijac','grejac','grijanje','grejanje','kalorifer'],
  ['ventilator','propeler','puhalo'], ['klima','klime','klimu'], ['klapna','leptir gasa','klapna gasa'],
  ['bobina','bombina','bobine','kalem paljenja'], ['lambda','lamda','lambda sonda'],
  ['protokomjer','protokomer','mjerac protoka','merac protoka'], ['rame','ramenjaca','ramenjak','trokut','vilica'],
  ['glavcina','glavcine','rukavac'], ['poluosovina','poluosovine','homokinetika','homokineticki'],
  ['gepek','gepeka','prtljaznik','prtljaznika','peta vrata'], ['xenon','ksenon'], ['kvaka','kvake','steka','rucka vrata'],
  ['suspleh','susplah','zastita motora'], ['pdc','parking senzor','senzor parkiranja','parkirni senzor'],
  ['dpf','fap','filter cestica'], ['kuka','vucna kuka','vucnica'], ['spaner','zatezac'], ['sarka','sarke','sarnir'],
  ['patosnice','patosnica','tepisi','tepih'], ['ratkape','ratkapa','radkape'], ['displej','display','ekran'],
  ['zvucnik','zvucnici'], ['pojacalo','amplifier'], ['kompjuter','komjuter','racunar','ecu'],
  ['letva','volanska letva'], ['amortizer','amortizeri','amortiser'], ['opruga','opruge','feder','federa'],
  ['auspuh','ispuh','izduvni','izduv'], ['katalizator','katalizatori'], ['usisna','usisni','usis'],
  ['bregasta','bregaste','bregasto'], ['radilica','radilice','koljenasto','kolenasto'],
  ['imobilajzer','imobilizer','imobilizator'], ['plin','lpg','tng','autoplin'], ['tank','rezervoar'],
];
const normalizuj = s => s.toLowerCase().replace(/[čć]/g,'c').replace(/š/g,'s').replace(/ž/g,'z').replace(/đ/g,'dj');
// Samo javno dostupne zalihe. Strane su vezane za izvorni tip dijela.
const drugiOem = "regexp_replace(upper(d.spec->>'drugi_oem'), '[^A-Z0-9]', '', 'g')";
function prijedloziOem(izraz) {
  const broj = '(' + izraz + ' COLLATE "C")';
  return `(SELECT DISTINCT ${broj} AS broj FROM dijelovi d
    JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()}
    WHERE ${AKTIVAN} AND ${broj} >= $1 AND ${broj} < $2
    ORDER BY broj LIMIT 8)`;
}

r.get('/oem-prijedlozi', asyncH(async (req, res) => {
  const pocetak = normOem(req.query.q);
  if (pocetak.length < 4 || pocetak.length > 64) return res.json([]);
  // U C redoslijedu '[' dolazi odmah iza 'Z', posljednjeg dozvoljenog znaka.
  const { rows } = await q(`${prijedloziOem('d.oem_norm')}
    UNION ${prijedloziOem(drugiOem)} ORDER BY broj LIMIT 8`, [pocetak, pocetak + '[']);
  res.json(rows.map(r => r.broj));
}));

async function ucitajFiltere() {
  const polja = ['gorivo','karoserija','pogon','mjenjac','broj_brzina','ccm','kod_boje','kod_motora','kod_mjenjaca'];
  const izraz = k => k === 'gorivo' ? 'd.gorivo' : "d.spec->>'" + k + "'";
  const izbor = polja.map(k => 'array_agg(DISTINCT ' + izraz(k) + ') AS ' + k);
  const { rows: [opcije] } = await q(`SELECT ${izbor.join(', ')},
    array_agg(DISTINCT o.grad) grad,
    array_agg(DISTINCT ARRAY[m.slug, CASE WHEN NOT d.rucno_vozilo THEN COALESCE(d.spec->>'model_izvora',d.model_izvora) END, d.spec->>'marka_izvora', d.spec->>'vozilo'])
      FILTER (WHERE CASE WHEN NOT d.rucno_vozilo THEN COALESCE(d.spec->>'model_izvora',d.model_izvora) END IS NOT NULL) modeli
    ${SPOJEVI} WHERE ${AKTIVAN}`, []);
  const { rows: strane } = await q(`SELECT DISTINCT d.spec->>'strana_dijela' strana,
    COALESCE(d.spec->>'tip_izvora', d.naziv) tip
    ${SPOJEVI} WHERE ${AKTIVAN} AND d.spec->>'strana_dijela' IS NOT NULL`, []);
  const { rows } = await q('SELECT naziv, nazivi FROM javni_tipovi', []);
  const mapa = new Map(rows.flatMap(t => t.nazivi.map(n => [slugify(n), t.naziv])));
  return { ...opcije, tipovi: rows.map(t => t.naziv),
    strane: strane.map(x => ({ ...x, tip: mapa.get(slugify(x.tip)) || x.tip })).filter(x => x.tip && x.strana) };
}

// Samo prijedlozi. Istovremene posjete dijele jedan upit za istu aplikaciju.
const filteri = new WeakMap();
r.get('/filteri', asyncH(async (req, res) => {
  const app = req.app || req;
  let zapis = filteri.get(app);
  if (!zapis || zapis.do <= Date.now()) {
    zapis = { do: Date.now() + 60000, podaci: ucitajFiltere() };
    filteri.set(app, zapis);
  }
  try { res.json(await zapis.podaci); }
  catch (e) {
    if (filteri.get(app) === zapis) filteri.delete(app);
    throw e;
  }
}));

r.get('/dijelovi', opcionalno, asyncH(async (req, res) => {
  const uslovi = [AKTIVAN];
  const p = [];
  const dodaj = (sql, v) => { p.push(v); uslovi.push(sql.replace('?', `$${p.length}`)); };

  const tekst = String(req.query.q || '').trim();
  if (req.query.donor && tekst) {
    const k = req.korisnik;
    if (!(k?.uloga === 'otpad' || (k?.uloga === 'kupac' && k.servis)))
      return res.status(403).json({ greska: 'Prijavite se kao servis ili otpad.' });
  }
  if (req.query.tip) {
    // Izbor s liste traži samo izvorni tip ili njegov odobreni sinonim.
    // Bez izvornog tipa prihvati samo cijeli naziv, nikad procjenu za poštarinu.
    const tip = Number(req.query.tip);
    if (!Number.isInteger(tip) || tip < 1 || tip > 2147483647) uslovi.push('FALSE');
    else dodaj(`${TIP_DIJELA} = ANY(ARRAY
      (SELECT ${normTip('n')} FROM javni_tipovi t CROSS JOIN LATERAL unnest(t.nazivi) AS imena(n)
       WHERE t.id = ?))`, tip);
  } else if (tekst) {
    const oem = normOem(tekst);
    // Pojmovi pretrage moraju se svi pojaviti (naziv, OEM, marka, model, generacija)
    const rijeci = normalizuj(tekst).replace(/prednje svjetlo/g, 'far').split(/\s+/).slice(0, 6);
    const dijelovi = rijeci.map(w => {
      const opcije = sinonimi.find(grupa => grupa.includes(w)) || [w];
      const uzorak = x => '%' + x.replace(/[\\%_]/g, '\\$&') + '%';
      const fraze = opcije.some(x => x.includes(' '));
      // Za fraze prvo suzi kandidate po jednoj riječi, pa provjeri cijelu
      // frazu u izvornom redoslijedu, čak i na granici između dva polja.
      const rijec = x => x.split(' ').sort((a,b) => b.length-a.length)[0];
      const param = '$' + p.push([...new Set(opcije.map(x => uzorak(rijec(x))))]) + '::text[]';
      const kandidati = `(${opisDijela} LIKE ANY(${param}) OR ${katalogUslov(param)})`;
      if (!fraze) return kandidati;
      p.push(opcije.map(uzorak));
      return `(${kandidati} AND ${bezKvacica("concat_ws(' ', d.naziv, d.oem, m.naziv, mo.naziv, g.naziv, CASE WHEN NOT d.rucno_vozilo THEN d.model_izvora END, d.motor)")} LIKE ANY($${p.length}::text[]))`;
    });
    let sql = `(${dijelovi.join(' AND ')})`;
    if (oem.length >= 5 && /\d/.test(oem)) { p.push(`%${oem}%`); sql = `(${sql} OR d.oem_norm LIKE $${p.length})`; }
    // Cijeli upit koji je naziv ili zamjenski naziv tipa nađe sve dijelove tog tipa,
    // i pod izvornim nazivom nakon spajanja ili preimenovanja.
    const kljuc = slugify(tekst);
    const tipovi = kljuc ? (await q('SELECT id, kljuc, nazivi FROM javni_tipovi', [])).rows
      .filter(t => t.kljuc === kljuc || t.nazivi.some(n => slugify(n) === kljuc)).map(t => t.id) : [];
    if (tipovi.length) {
      const k = p.push(tipovi);
      sql = `(${sql} OR ${TIP_DIJELA} = ANY(ARRAY
        (SELECT ${normTip('n')} FROM javni_tipovi t CROSS JOIN LATERAL unnest(t.nazivi) AS imena(n)
         WHERE t.id = ANY($${k}::int[]))))`;
    }
    if (req.query.donor) {
      const sifra = p.push(tekst);
      const pogodak = poInternetId(tekst);
      const ili = [sql, `lower(d.spec->>'interna_sifra')=lower($${sifra})`];
      if (pogodak) ili.push(pogodak);
      if (oem) {
        const i = p.push(oem);
        ili.push(`d.oem_norm=$${i}`, `${drugiOem}=$${i}`);
      }
      sql = '(' + ili.join(' OR ') + ')';
    }
    uslovi.push(sql);
  }
  function poInternetId(unos) {
    const oznaka = procitajInternetId(unos);
    if (!oznaka) return null;
    const dio = `d.id = $${p.push(oznaka.id)}`;
    return `(${dio} AND d.otpad_id = $${p.push(oznaka.otpadId)})`;
  }
  let prioritet = '';
  const oznaka = String(req.query.oznaka || '').trim();
  if (oznaka) {
    const opcije = [`lower(d.spec->>'interna_sifra') = lower($${p.push(oznaka)})`];
    const oem = normOem(oznaka);
    if (oem) {
      const n = p.push(oem);
      opcije.push(`d.oem_norm = $${n}`, `${drugiOem} COLLATE "C" = $${n}`);
    }
    const pogodak = poInternetId(oznaka);
    if (pogodak) {
      opcije.push(pogodak);
      prioritet = `(${pogodak}) DESC, `;
    }
    uslovi.push('(' + opcije.join(' OR ') + ')');
  }
  if (req.query.oem) dodaj('d.oem_norm LIKE ?', `%${normOem(req.query.oem)}%`);
  const sadrzi = (kolona, vrijednost) => dodaj(`strpos(${bezKvacica(kolona)}, ?) > 0`, normalizuj(String(vrijednost).trim()));
  if (req.query.model) {
    const upit = upitModela(req.query.model);
    const [prva, ...ostalo] = upit.split(' ');
    const marka = "coalesce(m.naziv, d.spec->>'marka_izvora')";
    const model = "concat_ws(' ', mo.naziv, g.naziv, CASE WHEN g.od_god IS NOT NULL THEN concat('(',g.od_god,'–',g.do_god,')') END, g.kod, CASE WHEN NOT d.rucno_vozilo THEN concat_ws(' ', d.model_izvora, d.spec->>'model_izvora', d.spec->>'vozilo') END)";
    // Svaka višerječna pretraga mora sadržati i najdužu riječ.
    const token = [prva, ...ostalo].sort((a,b) => b.length - a.length)[0];
    if (token && (!ostalo.length || token.length >= 3)) {
      const param = '$' + p.push(['%' + normalizuj(token).replace(/[\\%_]/g, '\\$&') + '%']) + '::text[]';
      uslovi.push(`(${katalogUslov(param, true)} OR ${izvorModela} LIKE ANY(${param})
        OR (d.marka_id IS NULL AND ${bezKvacica("d.spec->>'marka_izvora'")} LIKE ANY(${param})))`);
    }
    if (ostalo.length) {
      // Marka i model mogu biti razdvojeni klasom, npr. Mercedes-Benz E W212.
      const cijeli = p.push(upit);
      const pocetak = p.push(prva);
      const nastavak = p.push(ostalo.join(' '));
      uslovi.push(`(strpos(${bezKvacica(`concat_ws(' ', ${marka}, ${model})`)}, $${cijeli}) > 0 OR
        (strpos(${bezKvacica(marka)}, $${pocetak}) > 0 AND strpos(${bezKvacica(model)}, $${nastavak}) > 0))`);
    }
  }
  if (req.query.motor) sadrzi('d.motor', req.query.motor);
  if (req.query.gorivo) sadrzi('d.gorivo', req.query.gorivo);
  if (req.query.godiste) dodaj('d.godiste = ?', int(req.query.godiste));
  for (const [k, uslov] of Object.entries({
    godiste_od: 'd.godiste >= ?', godiste_do: 'd.godiste <= ?', km_od: 'd.km >= ?', km_do: 'd.km <= ?',
  })) if (req.query[k]) dodaj(uslov, int(req.query[k]));
  if (req.query.internet_id) {
    uslovi.push(poInternetId(req.query.internet_id) || 'FALSE');
  }
  for (const k of atributi) {
    const vrijednost = k === 'interna_sifra' ? req.query.sifra || req.query.interna_sifra : req.query[k];
    if (!vrijednost) continue;
    const kolona = `d.spec->>'${k}'`;
    if (['kw','ccm','euro_norma','strana_dijela','interna_sifra','kod_boje','kod_mjenjaca','broj_brzina'].includes(k)) {
      dodaj(`lower(${kolona}) = lower(?)`, String(vrijednost).trim());
    } else sadrzi(kolona, vrijednost);
  }
  if (String(req.query.marka).startsWith('izvor:')) dodaj("d.spec->>'marka_izvora' = ?", String(req.query.marka).slice(6));
  else if (req.query.marka) dodaj('m.slug = ?', String(req.query.marka));
  if (req.query.generacija) dodaj('d.generacija_id = ?', int(req.query.generacija));
  if (req.query.kategorija) dodaj('k.slug = ?', String(req.query.kategorija));
  if (req.query.donor) dodaj('d.donor_id = ?', int(req.query.donor, 0));
  if (req.query.otpad) dodaj('o.slug = ?', String(req.query.otpad));
  if (req.query.grad) sadrzi('o.grad', req.query.grad);
  if (req.query.min) dodaj('d.cijena_km >= ?', Number(req.query.min));
  if (req.query.max) dodaj('d.cijena_km <= ?', Number(req.query.max));

  const sortovi = {
    novo: 'd.kreiran DESC',
    jeftino: 'd.cijena_km ASC',
    skupo: 'd.cijena_km DESC',
    km: 'd.km ASC NULLS LAST',
  };
  const sort = Object.hasOwn(sortovi, req.query.sort) ? sortovi[req.query.sort] : sortovi.novo;
  const pocetna = req.query.pregled === '1' && uslovi.length === 1;
  const poStrani = pocetna ? 8 : 24;
  const strana = pocetna ? 1 : Math.max(1, int(req.query.strana, 1));
  const samoOglasi = req.query.generacija && !tekst && !req.query.model && !req.query.marka && !req.query.kategorija &&
    !req.query.otpad && !req.query.grad;
  const izvor = samoOglasi
    ? `FROM dijelovi d WHERE d.otpad_id = ANY(ARRAY(SELECT o.id FROM otpadi o WHERE ${VIDLJIV()})) AND`
    : `${SPOJEVI} WHERE`;
  const gdje = uslovi.join(' AND ');
  const red = `${prioritet}${sort}, d.id DESC`;
  const granice = `LIMIT ${poStrani} OFFSET ${(strana - 1) * poStrani}`;
  // Bez filtera saberi broj aktivnih oglasa po vidljivom otpadu.
  const broj = async () => (await q(uslovi.length === 1
    ? `SELECT coalesce(sum(b.n),0)::int ukupno FROM otpadi o
       JOIN (SELECT d.otpad_id, count(*) n FROM dijelovi d WHERE ${AKTIVAN}
             GROUP BY d.otpad_id) b ON b.otpad_id=o.id WHERE ${VIDLJIV()}`
    : `SELECT COUNT(*)::int ukupno ${SPOJEVI} WHERE ${gdje}`, p)).rows[0].ukupno;

  let rows, ukupno;
  if (uslovi.length === 1 && sort === sortovi.novo && strana === 1) {
    const rezultat = q(`WITH izbor AS MATERIALIZED (
      SELECT d.id FROM dijelovi d
      JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()}
      WHERE ${AKTIVAN} ORDER BY d.kreiran DESC, d.id DESC LIMIT ${poStrani}
    ) SELECT ${POLJA_LISTE} ${SPOJEVI} JOIN izbor i ON i.id = d.id
      ORDER BY ${red}`, []);
    if (pocetna) return res.json({ dijelovi: (await rezultat).rows });
    const [lista, n] = await Promise.all([rezultat, broj()]);
    rows = lista.rows;
    ukupno = n;
  } else {
    // Filtere primijeni jednom. Slike i ostale podatke čitaj tek za odabrana 24 ID-a.
    const rezultat = await q(`WITH izbor AS MATERIALIZED (
      SELECT d.id, COUNT(*) OVER ()::int AS broj ${izvor} ${gdje} ORDER BY ${red} ${granice}
    ) SELECT ${POLJA_LISTE}, i.broj ${SPOJEVI} JOIN izbor i ON i.id = d.id ORDER BY ${red}`, p);
    ukupno = rezultat.rows[0]?.broj ?? (strana > 1 ? await broj() : 0);
    rows = rezultat.rows.map(({ broj, ...dio }) => dio);
  }
  // Potražnja: samo prva strana stvarne pretrage (tekst, OEM, vozilo ili grupa), ne listanje jednog otpada
  if (strana === 1 && !req.query.otpad && (tekst || req.query.oem || req.query.generacija || req.query.kategorija)) {
    const oem = req.query.oem ? normOem(req.query.oem) : oemIzTeksta(tekst);
    const tip = !oem && tekst ? await tipIzTeksta(tekst).catch(() => null) : null;
    zabiljezi(req, {
      vrsta: 'pretraga', marka: req.query.marka ? String(req.query.marka) : null, generacija_id: int(req.query.generacija),
      kategorija: req.query.kategorija ? String(req.query.kategorija) : null, kategorija_id: tip?.kategorija_id,
      tip_id: tip?.id, oem_norm: oem, tekst: oem ? null : tekst || null, rezultata: ukupno,
    });
  }
  res.json({ dijelovi: rows, ukupno, strana, strana_ukupno: Math.max(1, Math.ceil(ukupno / poStrani)) });
}));

r.get('/dijelovi/:id', opcionalno, asyncH(async (req, res) => {
  const { rows: [dio] } = await q(`
    SELECT d.*, EXISTS (
      SELECT 1 FROM donori v JOIN generacije gen ON gen.id=v.katalog_gen AND NOT gen.arhivirana
      WHERE v.id=d.donor_id AND v.otpad_id=d.otpad_id AND EXISTS (
        SELECT 1 FROM dijelovi dio WHERE dio.donor_id=v.id AND dio.otpad_id=v.otpad_id
          AND dio.status='aktivan' AND dio.kolicina>0)
    ) AS donor_vidljiv, ${TEZINA} tezina, (SELECT naziv FROM tipovi_dijelova WHERE id = d.tip_id) tip, COALESCE(m.naziv,d.spec->>'marka_izvora') marka, m.slug marka_slug, COALESCE(mo.naziv,d.model_izvora) model, g.naziv generacija, g.od_god, g.do_god,
           k.naziv kategorija, k.slug kategorija_slug,
           json_build_object('id', o.id, 'naziv', o.naziv, 'slug', o.slug, 'grad', o.grad, 'adresa', o.adresa,
             'telefon', o.telefon, 'viber',o.viber,'whatsapp',o.whatsapp,'email', o.email, 'mapa_link', o.mapa_link, 'lat', o.lat, 'lng', o.lng, 'opis', o.opis,
             'dostava_info', o.dostava_info,
             'licno_preuzimanje', o.licno_preuzimanje, 'stanje_potvrdjeno', o.stanje_potvrdjeno, 'ocjene', (SELECT json_build_object('prosjek', ROUND(AVG(oc.ocjena)::numeric, 1), 'broj', COUNT(*)) FROM ocjene oc WHERE oc.otpad_id = o.id)) otpad_info
    ${SPOJEVI} WHERE d.id = $1`, [int(req.params.id)]);
  if (!dio) return res.status(404).json({ greska: 'Dio nije pronađen.' });
  const stari = izOpisa(dio.opis);
  dio.opis = stari.opis;
  dio.spec = { ...stari.podaci, ...dio.spec };
  // Prethodni uvoz spajao je kW i motor. Prikaži ih odvojeno i prije nove sinhronizacije.
  const snaga = dio.motor?.match(/\b(\d+(?:[.,]\d+)?)\s*kW\b/i);
  if (snaga) {
    dio.spec.kw ||= snaga[1];
    dio.motor = dio.motor.replace(snaga[0], '').replace(/\s+/g, ' ').trim();
  }
  if (dio.rucno_vozilo) {
    delete dio.spec.vozilo;
    delete dio.spec.model_izvora;
    delete dio.spec.marka_izvora;
    delete dio.model_izvora;
  }
  for (const k of ['izvor_vozila','auto_gen','auto_marka','sigurnost','rucno_vozilo']) delete dio[k];
  if (dio.spec?.tocak) dio.mjere_vozila=vozilaZaFelnu(dio.spec);
  delete dio.vanjska_sifra;
  delete dio.stanje;
  zabiljezi(req, { vrsta: 'pregled', dio_id: dio.id, otpad_id: dio.otpad_id, marka_id: dio.marka_id, generacija_id: dio.generacija_id,
    kategorija_id: dio.kategorija_id, tip_id: dio.tip_id, oem_norm: dio.oem_norm });

  // Isti OEM broj kod drugih otpada
  let isti = [];
  if (dio.oem_norm) {
    ({ rows: isti } = await q(
      `SELECT ${POLJA_LISTE} ${SPOJEVI} WHERE ${AKTIVAN} AND d.oem_norm = $1 AND d.id <> $2
       ORDER BY d.cijena_km LIMIT 8`, [dio.oem_norm, dio.id]));
  }
  const sluzbe = await cjenovnik(dio.otpad_id);
  const postarina = Number(dio.tezina) > 0 ? opcije(sluzbe, Number(dio.tezina)) : [];
  const dostava_na_upit = !postarina.length;
  if (!dio.donor_vidljiv) dio.donor_id = null;
  delete dio.donor_vidljiv;
  delete dio.tezina;
  delete dio.tezina_kg;
  res.json({ ...dio, isti_oem: isti, postarina, dostava_na_upit });
}));

// ---------- Otpadi ----------

r.get('/otpadi', asyncH(async (_req, res) => {
  const { rows } = await q(`
    SELECT o.id, o.naziv, o.slug, o.grad, o.telefon, o.viber, o.whatsapp, o.lat, o.lng, o.stanje_potvrdjeno, (SELECT json_build_object('prosjek', ROUND(AVG(oc.ocjena)::numeric, 1), 'broj', COUNT(*)) FROM ocjene oc WHERE oc.otpad_id = o.id) ocjene,
      (SELECT COUNT(*)::int FROM dijelovi d WHERE d.otpad_id = o.id AND ${AKTIVAN}) broj
    FROM otpadi o WHERE ${VIDLJIV()} ORDER BY o.naziv`);
  res.json(rows);
}));

r.get('/otpadi/:slug', asyncH(async (req, res) => {
  const { rows: [o] } = await q(`
    SELECT o.id, o.naziv, o.slug, o.grad, o.adresa, o.telefon, o.viber, o.whatsapp, o.email, o.mapa_link, o.lat, o.lng, o.opis,
           o.dostava_info, o.licno_preuzimanje, (SELECT json_build_object('prosjek', ROUND(AVG(oc.ocjena)::numeric, 1), 'broj', COUNT(*)) FROM ocjene oc WHERE oc.otpad_id = o.id) ocjene,
      o.stanje_potvrdjeno, ${SAMO_ZIVI() ? ZIV('o') : 'TRUE'} AS ziv,
      (SELECT COUNT(*)::int FROM dijelovi d WHERE d.otpad_id = o.id AND ${AKTIVAN}) broj
    FROM otpadi o WHERE o.slug = $1 AND o.odobren`, [req.params.slug]);
  if (!o) return res.status(404).json({ greska: 'Otpad nije pronađen.' });
  const { rows: recenzije } = await q(
    `SELECT ocjena, komentar, ime, kreiran FROM ocjene WHERE otpad_id = $1 ORDER BY kreiran DESC LIMIT 20`, [o.id]);
  if (!o.ziv) o.broj = 0;
  res.json({ ...o, recenzije, zivo_sati: ZIVO_SATI() });
}));

r.get('/statistika', asyncH(async (_req, res) => {
  const { rows: [s] } = await q(`
    SELECT (SELECT COUNT(*)::int FROM dijelovi d JOIN otpadi o ON o.id = d.otpad_id AND ${VIDLJIV()} WHERE ${AKTIVAN}) dijelova,
           (SELECT COUNT(*)::int FROM otpadi o WHERE ${VIDLJIV()}) otpada`);
  res.json(s);
}));

// Postavke za frontend: kursevi i paketi
r.get('/postavke', (_req, res) => {
  res.json({
    kurs_eur: KURS_EUR,
    kurs_rsd_eur: parseFloat(process.env.KURS_RSD_EUR || '117.2'),
    paketi: POSTAVKE(),
    telegram: tgUkljucen(),
  });
});

export default r;
