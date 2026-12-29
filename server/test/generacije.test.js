// Ne treba baza ni npm paketi: lista generacija, uparivanje dijela i usklađivanje kataloga.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KATALOG } from '../db/katalog-podaci.js';
import { slugify } from '../lib/util.js';
import {
  nadjiMarku, rasponIzVozila, izaberiPoGodinama, indeksNaziva, nadjiPoNazivuIzvora, slugGeneracije,
  kandidatiPoNazivu, godineSeSlazu,
} from '../lib/generacije.js';
import { ucitajListu, uskladiGeneracije } from '../lib/katalog-generacija.js';

const lista = ucitajListu();

test('Lista generacija: bez duplikata, ispravne godine, nazivi iz programa', () => {
  assert.equal(lista.length,2327);
  assert.equal(new Set(lista.map(r=>r.marka)).size,60);
  assert.equal(new Set(lista.map(r=>r.marka+'|'+r.model)).size,834);
  const vidjeno = new Set();
  const slugovi = new Set();
  for (const r of lista) {
    for (const k of ['marka', 'model', 'naziv']) assert.ok(r[k] && typeof r[k] === 'string', JSON.stringify(r));
    assert.ok(Number.isInteger(r.od) && r.od >= 1950 && r.od <= 2026, JSON.stringify(r));
    assert.ok(r.do === null || (Number.isInteger(r.do) && r.do >= r.od), JSON.stringify(r));
    const k = `${slugify(r.marka)}|${slugify(r.model)}|${slugify(r.naziv)}`;
    assert.ok(!vidjeno.has(k), `dupla generacija ${k}`);
    vidjeno.add(k);
    const s = `${slugify(r.marka)}|${slugify(r.model)}|${slugGeneracije(r.naziv, r.od, r.do)}`;
    assert.ok(!slugovi.has(s), `dupli slug ${s}`);
    slugovi.add(s);
    if (r.nazivi) assert.ok(Array.isArray(r.nazivi) && r.nazivi.every((n) => typeof n === 'string' && n));
  }
  const faceliftovi = lista.filter((r) => /facelift|LCI/i.test(r.naziv)).length;
  assert.ok(faceliftovi > 700, `faceliftova ${faceliftovi}`);
});

test('Marka: VW i Volkswagen, Mercedes i MB, tačan naziv prije početka naziva', () => {
  const marke = [
    { id: 1, slug: 'volkswagen' }, { id: 2, slug: 'mercedes-benz' }, { id: 3, slug: 'mg' },
    { id: 4, slug: 'mazda' }, { id: 5, slug: 'alfa-romeo' }, { id: 6, slug: 'mini' },
  ];
  assert.equal(nadjiMarku(marke, 'VW')?.id, 1);
  assert.equal(nadjiMarku(marke, 'Volkswagen')?.id, 1);
  assert.equal(nadjiMarku(marke, 'Mercedes')?.id, 2);
  assert.equal(nadjiMarku(marke, 'MB')?.id, 2);
  assert.equal(nadjiMarku(marke, 'Mercedes-Benz')?.id, 2);
  assert.equal(nadjiMarku(marke, 'MG')?.id, 3);
  assert.equal(nadjiMarku(marke, 'Alfa')?.id, 5);
  assert.equal(nadjiMarku(marke, 'MINI')?.id, 6);
  assert.equal(nadjiMarku(marke, ''), null);
  assert.equal(nadjiMarku(marke, null), null);
});

test('Raspon godina iz naziva vozila', () => {
  assert.deepEqual(rasponIzVozila('Golf 7 (12-17)'), { od: 2012, do: 2017 });
  assert.deepEqual(rasponIzVozila('Golf 7 (17-20)'), { od: 2017, do: 2020 });
  assert.deepEqual(rasponIzVozila('Golf 4 (97-03)'), { od: 1997, do: 2003 });
  assert.deepEqual(rasponIzVozila('Golf 8 (20-)'), { od: 2020, do: null });
  assert.deepEqual(rasponIzVozila('Passat (2005–2010)'), { od: 2005, do: 2010 });
  assert.equal(rasponIzVozila('Golf 7'), null);
  assert.equal(rasponIzVozila(''), null);
});

// Katalog kao što ga vraća baza: generacije s marka_id i nazivima iz programa
function katalogIzListe() {
  const marke = [...new Set(lista.map((r) => r.marka))].map((naziv, i) => ({ id: i + 1, naziv, slug: slugify(naziv) }));
  const gens = lista.map((r, i) => ({
    id: i + 1, naziv: r.naziv, kod: r.kod, od_god: r.od, do_god: r.do, model: r.model,
    marka_id: marke.find((m) => m.naziv === r.marka).id, nazivi_izvora: r.nazivi || [],
  }));
  return { marke, gens, indeks: indeksNaziva(gens) };
}

test('Dio iz programa otpada ide na pravu generaciju ili facelift', () => {
  const { marke, gens, indeks } = katalogIzListe();
  const gen = (marka, r) => {
    const id = nadjiPoNazivuIzvora(indeks, nadjiMarku(marke, marka)?.id, r);
    return id ? gens.find((g) => g.id === id).naziv : id;
  };
  assert.equal(gen('VW', { model: 'Golf 7', vozilo: 'Golf 7 (12-17)', godiste: 2012 }), 'Golf VII');
  assert.equal(gen('VW', { model: 'Golf 7', vozilo: 'Golf 7 (17-20)', godiste: 2017 }), 'Golf VII facelift');
  // godina vozila na granici: raspon iz programa odlučuje
  assert.equal(gen('Volkswagen', { model: 'Golf 7', vozilo: 'Golf 7 (12-17)', godiste: 2016 }), 'Golf VII');
  assert.equal(gen('VW', { model: 'GOLF 5', vozilo: 'Golf 5 (03-08)' }), 'Golf V');
  // izvedbe iste generacije su spojene, pa nema dvoumljenja
  assert.equal(gen('VW', { model: 'Golf III', godiste: 1995 }), undefined); // nema naziva iz programa: staro uparivanje
  assert.equal(gen('Opel', { model: 'Astra G', godiste: 2000 }), 'Astra G');
  // bez godina i s više generacija: ne pogađa, dio ostaje na modelu
  assert.equal(gen('VW', { model: 'Golf 7' }), null);
  // naziv koji nije u katalogu: staro uparivanje
  assert.equal(gen('VW', { model: 'Nepoznat model' }), undefined);
  // dio bez marke
  assert.equal(nadjiPoNazivuIzvora(indeks, undefined, { model: 'Golf 7' }), undefined);
  // Mercedes kao MB
  const e = gen('MB', { model: 'E W212', vozilo: 'E W212 (09-13)' });
  assert.ok(e === null || /W212/.test(e), String(e));
});

test('Izbor po godinama', () => {
  const k = [{ id: 1, od_god: 2012, do_god: 2016 }, { id: 2, od_god: 2016, do_god: 2020 }, { id: 3, od_god: 2020, do_god: null }];
  assert.equal(izaberiPoGodinama(k, { godiste: 2014 })?.id, 1);
  assert.equal(izaberiPoGodinama(k, { godiste: 2016 })?.id, 2); // granica: generacija koja je tada počela
  assert.equal(izaberiPoGodinama(k, { godiste: 2026 })?.id, 3); // do danas
  assert.equal(izaberiPoGodinama(k, { raspon: { od: 2013, do: 2016 } })?.id, 1);
  assert.equal(izaberiPoGodinama(k, { raspon: { od: 2017, do: null } })?.id, 2); // "(17-)": generacija iz 2017.
  assert.equal(izaberiPoGodinama(k, { raspon: { od: 2015, do: 2017 } }), null); // isto preklapanje → ne pogađaj
  assert.equal(izaberiPoGodinama(k, {}), null);
  assert.equal(izaberiPoGodinama([k[0]], {})?.id, 1);
});

// Mala baza u memoriji koja razumije samo upite iz katalog-generacija.js i čuva jedinstvene ključeve
function memorijskaBaza() {
  const t = { marke: [], modeli: [], generacije: [], iskljuceno: [] };
  const id = { marke: 0, modeli: 0, generacije: 0 };
  const jedinstveno = (tabela, red, polja) => {
    const k = polja.map((p) => red[p]).join('|');
    const dupli = t[tabela].filter((x) => x !== red && polja.map((p) => x[p]).join('|') === k);
    if (dupli.length) throw new Error(`UNIQUE ${tabela} ${k}`);
  };
  const upsert = (tabela, red, polja, izmjene) => {
    const k = polja.map((p) => red[p]).join('|');
    let x = t[tabela].find((y) => polja.map((p) => y[p]).join('|') === k);
    if (x) Object.assign(x, Object.fromEntries(izmjene.map((p) => [p, red[p]])));
    else { x = { id: ++id[tabela], ...red }; t[tabela].push(x); }
    return { rows: [{ ...x }] };
  };
  const query = async (sql, p = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith('SELECT id, naziv, slug FROM marke')) return { rows: t.marke.map((x) => ({ ...x })) };
    if (s.startsWith('SELECT id, marka_id, naziv, slug, rucno FROM modeli')) return { rows: t.modeli.map((x) => ({ rucno: false, ...x })) };
    if (s.startsWith('SELECT id, model_id, naziv, slug, kljuc_liste, rucno FROM generacije')) {
      return { rows: t.generacije.map((x) => ({ kljuc_liste: null, rucno: false, ...x })) };
    }
    if (s.startsWith('SELECT kljuc FROM katalog_iskljuceno')) return { rows: t.iskljuceno.map((kljuc) => ({ kljuc })) };
    if (s.startsWith('UPDATE generacije SET kljuc_liste = $2')) { t.generacije.find((y) => y.id === p[0]).kljuc_liste = p[1]; return { rows: [] }; }
    if (s.startsWith('INSERT INTO marke')) return upsert('marke', { naziv: p[0], slug: p[1] }, ['slug'], ['naziv']);
    if (s.startsWith('INSERT INTO modeli')) return upsert('modeli', { marka_id: p[0], naziv: p[1], slug: p[2] }, ['marka_id', 'slug'], ['naziv']);
    if (s.startsWith('UPDATE modeli SET naziv = $2, slug = $3')) {
      const x = t.modeli.find((y) => y.id === p[0]); Object.assign(x, { naziv: p[1], slug: p[2] });
      jedinstveno('modeli', x, ['marka_id', 'slug']); return { rows: [] };
    }
    if (s.startsWith('UPDATE modeli SET naziv = $2')) { t.modeli.find((y) => y.id === p[0]).naziv = p[1]; return { rows: [] }; }
    if (s.startsWith('INSERT INTO generacije')) {
      const [model_id, naziv, kod, od_god, do_god, slug, nazivi_izvora, provjeriti, kljuc_liste] = p;
      const k = `${model_id}|${slug}`;
      if (t.generacije.some((y) => y.rucno && `${y.model_id}|${y.slug}` === k)) return { rows: [] };
      return upsert('generacije', { model_id, naziv, kod, od_god, do_god, slug, nazivi_izvora, provjeriti, kljuc_liste }, ['model_id', 'slug'],
        ['naziv', 'kod', 'od_god', 'do_god', 'nazivi_izvora', 'provjeriti', 'kljuc_liste']);
    }
    if (s.startsWith('UPDATE generacije SET model_id')) {
      const x = t.generacije.find((y) => y.id === p[0]);
      Object.assign(x, { model_id: p[1], naziv: p[2], kod: p[3], od_god: p[4], do_god: p[5], nazivi_izvora: p[6], provjeriti: p[7], slug: p[8], kljuc_liste: p[9] });
      jedinstveno('generacije', x, ['model_id', 'slug']); return { rows: [] };
    }
    throw new Error('Nepoznat upit: ' + s.slice(0, 60));
  };
  return { t, query };
}

// Stari katalog upisan na stari način (kao seed prije ove izmjene)
async function stariKatalog(db) {
  for (const [marka, modeli] of Object.entries(KATALOG)) {
    const { rows: [m] } = await db.query('INSERT INTO marke', [marka, slugify(marka)]);
    for (const [model, gens] of Object.entries(modeli)) {
      const { rows: [mo] } = await db.query('INSERT INTO modeli', [m.id, model, slugify(model)]);
      for (const [naziv, kod, od, doG] of gens) {
        await db.query('INSERT INTO generacije', [mo.id, naziv, kod, od, doG, slugify(`${naziv}-${od}-${doG}`), [], false]);
      }
    }
  }
}

test('Usklađivanje kataloga čuva stare generacije (id, slug) i ništa ne briše', async () => {
  const db = memorijskaBaza();
  await stariKatalog(db);
  const prije = db.t.generacije.map((g) => ({ ...g }));
  const modelaPrije = db.t.modeli.length;
  const rez = await uskladiGeneracije(db, lista);
  assert.equal(rez.azuriranih, prije.length, 'svaka stara generacija je pronađena');
  // Grupne generacije iz starog seeda su opet u listi (izvedbe su spojene), pa nema naslijeđenih.
  const naslijedjene = 0;
  assert.equal(rez.novih, lista.length + naslijedjene - prije.length);
  assert.equal(db.t.generacije.length, lista.length + naslijedjene);
  for (const g of prije) {
    const sad = db.t.generacije.find((x) => x.id === g.id);
    assert.ok(sad, `obrisana generacija ${g.naziv}`);
    assert.equal(sad.slug, g.slug, `promijenjen slug ${g.naziv}`);
  }
  assert.ok(db.t.modeli.length >= modelaPrije);
  const model = (id) => db.t.modeli.find((m) => m.id === id);
  const gen = (naziv) => db.t.generacije.find((g) => g.naziv === naziv);
  // grupni model "Audi A4, S4" postaje "A4" (isti id), generacije ostaju u njemu
  const a4 = db.t.modeli.find((m) => m.naziv === 'A4');
  assert.equal(a4.id, prije.find((g) => g.naziv === 'A4 B8').model_id);
  assert.equal(model(gen('A4 B8').model_id).naziv, 'A4');
  // "206 / 207 / 208" se dijeli na tri modela
  assert.equal(model(gen('207').model_id).naziv, '207');
  assert.equal(model(gen('208 I').model_id).naziv, '208');
  // facelift kao posebna generacija s nazivom iz programa
  const fl = gen('Golf VII facelift');
  assert.equal(fl.od_god, 2016);
  assert.ok(fl.nazivi_izvora.includes('Golf 7'));
  // nijedan stari grupni model ne ostaje prazan
  for (const m of db.t.modeli) assert.ok(db.t.generacije.some((g) => g.model_id === m.id), `prazan model ${m.naziv}`);

  // drugi put: ništa novo, isti broj redova
  const opet = await uskladiGeneracije(db, lista);
  assert.equal(opet.novih, 0);
  assert.equal(opet.modela, 0);
  assert.equal(db.t.generacije.length, lista.length + naslijedjene);
});

test('Usklađivanje na praznoj bazi', async () => {
  const db = memorijskaBaza();
  const rez = await uskladiGeneracije(db, lista);
  assert.equal(rez.novih, lista.length);
  assert.equal(db.t.generacije.length, lista.length);
});

test('Ručne izmjene iz admina: seed ih ne gazi, a obrisano ne vraća', async () => {
  const db = memorijskaBaza();
  await uskladiGeneracije(db, lista);
  const golf = db.t.modeli.find((m) => m.naziv === 'Golf');
  const g7 = db.t.generacije.find((g) => g.naziv === 'Golf VII');
  const passat = db.t.modeli.find((m) => m.naziv === 'Passat');
  // admin ispravi generaciju (naziv, godine) i premjesti je u drugi model, preimenuje model
  Object.assign(g7, { naziv: 'Golf 7 ispravljen', od_god: 2013, model_id: passat.id, rucno: true });
  Object.assign(golf, { naziv: 'Golf hatchback', rucno: true });
  // admin obriše facelift
  const fl = db.t.generacije.find((g) => g.naziv === 'Golf VII facelift');
  db.t.generacije.splice(db.t.generacije.indexOf(fl), 1);
  db.t.iskljuceno.push(`g:${fl.kljuc_liste}`);
  const broj = db.t.generacije.length;

  const rez = await uskladiGeneracije(db, lista);
  assert.equal(rez.rucnih, 1);
  assert.equal(rez.iskljucenih, 1);
  assert.equal(rez.novih, 0);
  assert.equal(db.t.generacije.length, broj, 'ništa novo, obrisani facelift se ne vraća');
  const sad = db.t.generacije.find((g) => g.id === g7.id);
  assert.equal(sad.naziv, 'Golf 7 ispravljen');
  assert.equal(sad.od_god, 2013);
  assert.equal(sad.model_id, passat.id);
  assert.equal(db.t.modeli.find((m) => m.id === golf.id).naziv, 'Golf hatchback');
  assert.ok(!db.t.generacije.some((g) => g.naziv === 'Golf VII facelift'));

  // vraćeno na listu (rucno = false): seed opet postavi podatke iz liste
  sad.rucno = false;
  await uskladiGeneracije(db, lista);
  assert.equal(db.t.generacije.find((g) => g.id === g7.id).naziv, 'Golf VII');
});

test('Sigurno uparivanje: godine programa i kataloga razlikuju se najviše godinu', () => {
  const g = (id, naziv, od, doG, nazivi) => ({ id, naziv, od_god: od, do_god: doG, marka_id: 1, nazivi_izvora: nazivi });
  const ke = g(1, 'CX-5 KE', 2012, 2014, ['CX-5']);
  const kefl = g(2, 'CX-5 KE facelift', 2015, 2017, ['CX-5']);
  const kf = g(3, 'CX-5 KF', 2017, null, ['CX-5']);
  const sp4 = g(4, 'Sportage IV', 2016, 2019, ['Sportage']);
  const sp4fl = g(5, 'Sportage IV facelift', 2019, 2021, ['Sportage']);
  const civ9 = g(6, 'Civic IX', 2012, 2017, ['Civic']);
  const civ10 = g(7, 'Civic X', 2017, 2020, ['Civic']);
  const idx = indeksNaziva([ke, kefl, kf, sp4, sp4fl, civ9, civ10]);
  const provjeri = (r) => {
    const id = nadjiPoNazivuIzvora(idx, 1, r);
    const gen = [ke, kefl, kf, sp4, sp4fl, civ9, civ10].find((x) => x.id === id);
    return gen && godineSeSlazu(gen, kandidatiPoNazivu(idx, 1, r), r) ? gen.naziv : null;
  };
  // program kasni ili žuri godinu na oba kraja: isto vozilo
  assert.equal(provjeri({ model: 'CX-5', vozilo: 'CX-5 (11-15)', godiste: 2011 }), 'CX-5 KE');
  assert.equal(provjeri({ model: 'Sportage', vozilo: 'Sportage (15-18)', godiste: 2015 }), 'Sportage IV');
  assert.equal(provjeri({ model: 'Sportage', vozilo: 'Sportage (18-21)', godiste: 2018 }), 'Sportage IV facelift');
  // "do danas" s obje strane
  assert.equal(provjeri({ model: 'CX-5', vozilo: 'CX-5 (17-)', godiste: 2017 }), 'CX-5 KF');
  // dvije godine razlike: ostaje u pregledu
  assert.equal(provjeri({ model: 'Civic', vozilo: 'Civic (15-20)', godiste: 2015 }), null);
  // stvarno godište dijela daleko van generacije: ostaje u pregledu
  assert.equal(provjeri({ model: 'CX-5', vozilo: 'CX-5 (11-15)', godiste: 2009 }), null);
  // bez raspona u nazivu vozila nema tolerancije
  assert.equal(godineSeSlazu(ke, [ke, kefl, kf], { model: 'CX-5', godiste: 2011 }), false);
  // generacija koja nije među kandidatima naziva
  assert.equal(godineSeSlazu(civ10, [ke], { vozilo: 'CX-5 (17-20)' }), false);
  // dvije generacije u toleranciji: ne odlučuj
  const a = g(8, 'A', 2012, 2014, ['X']), b = g(9, 'B', 2013, 2015, ['X']);
  assert.equal(godineSeSlazu(a, [a, b], { vozilo: 'X (13-14)' }), false);
  // nepoznat naziv iz programa
  assert.equal(kandidatiPoNazivu(idx, 1, { model: 'Golf 7' }), null);
});
