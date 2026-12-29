// Usklađuje marke, modele i generacije s listom iz db/katalog-generacije.json.
// Ništa ne briše: postojeće generacije zadržavaju id i slug (linkovi i dijelovi ostaju),
// mijenjaju se samo naziv, kod, godine, model i nazivi iz programa otpada.
// Ručne izmjene iz admina (rucno) se ne diraju, a obrisano iz admina (katalog_iskljuceno) se ne vraća.
// Stari grupni modeli ("Audi A4, S4", "206 / 207 / 208") preimenuju se u novi model,
// a generacije koje pripadaju drugim modelima prebace se tamo.
import { readFileSync } from 'node:fs';
import { slugify } from './util.js';
import { preimenovanjaModela, slugGeneracije } from './generacije.js';

export function ucitajListu() {
  return JSON.parse(readFileSync(new URL('../db/katalog-generacije.json', import.meta.url), 'utf8'));
}

// Stalni ključ reda iz liste (marka|model|naziv), čuva se u generacije.kljuc_liste
export const kljucListe = (r) => `${slugify(r.marka)}|${slugify(r.model)}|${slugify(r.naziv)}`;
// Ključevi u katalog_iskljuceno: b: marka, m: model, g: generacija
export const kljucIskljucenja = {
  marka: (markaSlug) => `b:${markaSlug}`,
  model: (markaSlug, modelSlug) => `m:${markaSlug}|${modelSlug}`,
  generacija: (kljuc) => `g:${kljuc}`,
};

const stare = JSON.parse(readFileSync(new URL('../db/katalog-stare-generacije.json', import.meta.url), 'utf8'));
// Izvedbe iste generacije koje su bile razdvojene po motoru, točkovima ili nosivosti (npr. "407 (4-cil.)"
// i "407 (V6)"), a sada su jedna generacija: iz → u.
const spojene = JSON.parse(readFileSync(new URL('../db/katalog-spojene-izvedbe.json', import.meta.url), 'utf8'));

async function novaVerzija(db, verzija) {
  const { rows } = await db.query(`INSERT INTO verzije_vozila(verzija) VALUES ($1)
    ON CONFLICT DO NOTHING RETURNING verzija`, [verzija]);
  return rows.length > 0;
}

// Svaka verzija liste primjenjuje se samo jednom po bazi, u istoj transakciji s oznakom verzije.
export async function primijeniListuVozila(db) {
  if (await novaVerzija(db, 'tipovi-1799')) {
    await uskladiGeneracije(db);
    // Arhiviraj stare grupne generacije, osim onih koje su i dalje u listi.
    const uListi = new Set(ucitajListu().map(kljucListe));
    const zaArhivu = stare.map((r) => ({ ...r, kljuc: kljucListe(r) })).filter((r) => !uListi.has(r.kljuc));
    await db.query(`UPDATE generacije g SET arhivirana=true FROM modeli mo, marke m,
      jsonb_to_recordset($1::jsonb) AS x(marka text,model text,naziv text,kljuc text)
      WHERE mo.id=g.model_id AND m.id=mo.marka_id AND NOT g.rucno
      AND (g.kljuc_liste=x.kljuc OR (g.kljuc_liste IS NULL AND m.naziv=x.marka AND mo.naziv=x.model AND g.naziv=x.naziv))`,
      [JSON.stringify(zaArhivu)]);
  }
  if (await novaVerzija(db, 'dopuna-2291')) {
    await uskladiGeneracije(db);
    await spojiIzvedbe(db);
  }
}

// Dijelovi, zahtjevi, donori i pravila s razdvojene izvedbe prelaze na spojenu generaciju,
// a izvedba se arhivira (stari link po ID-u i dalje radi). Ručno uređene generacije se ne diraju.
export async function spojiIzvedbe(db, mapa = spojene) {
  const rez = { spojenih: 0, prebacenih: 0 };
  const lista = new Set(ucitajListu().map(kljucListe));
  // Generacija koja je ponovo u listi (npr. "407" umjesto "407 (4-cil.)") više nije arhivirana.
  await db.query('UPDATE generacije SET arhivirana = false WHERE arhivirana AND NOT rucno AND kljuc_liste = ANY($1::text[])',
    [[...lista]]);
  for (const s of mapa) {
    // iz_marka/iz_model: izvedba je bila pod drugom markom (npr. DS3 pod DS, sada pod Citroënom).
    const iz = kljucListe({ marka: s.iz_marka || s.marka, model: s.iz_model || s.model, naziv: s.iz });
    const u = kljucListe({ marka: s.marka, model: s.model, naziv: s.u });
    if (!lista.has(u)) continue;
    const { rows: [cilj] } = await db.query(
      'SELECT id, rucno FROM generacije WHERE kljuc_liste = $1 ORDER BY arhivirana, id LIMIT 1', [u]);
    if (!cilj) continue;
    if (!cilj.rucno) await db.query('UPDATE generacije SET arhivirana = false WHERE id = $1', [cilj.id]);
    const { rows: izvedbe } = await db.query(
      'SELECT id FROM generacije WHERE kljuc_liste = $1 AND id <> $2 AND NOT rucno', [iz, cilj.id]);
    for (const g of izvedbe) {
      const veze = [
        ['dijelovi', 'generacija_id'], ['dijelovi', 'auto_gen'], ['zahtjevi', 'generacija_id'],
        ['potraznja', 'generacija_id'], ['pravila_vozila', 'generacija_id'], ['donori', 'katalog_gen'],
      ];
      for (const [tabela, kolona] of veze) {
        const { rows } = await db.query(
          `UPDATE ${tabela} SET ${kolona} = $2 WHERE ${kolona} = $1 RETURNING 1`, [g.id, cilj.id]);
        if (tabela === 'dijelovi' && kolona === 'generacija_id') rez.prebacenih += rows.length;
      }
      await db.query('UPDATE generacije SET arhivirana = true WHERE id = $1', [g.id]);
      rez.spojenih++;
    }
  }
  return rez;
}

export async function uskladiGeneracije(db, lista = ucitajListu()) {
  const rez = { marki: 0, modela: 0, preimenovanih_modela: 0, novih: 0, azuriranih: 0, rucnih: 0, iskljucenih: 0 };
  const { rows: marke } = await db.query('SELECT id, naziv, slug FROM marke');
  const { rows: modeli } = await db.query('SELECT id, marka_id, naziv, slug, rucno FROM modeli');
  const { rows: gens } = await db.query('SELECT id, model_id, naziv, slug, kljuc_liste, rucno FROM generacije');
  const iskljuceno = new Set((await db.query('SELECT kljuc FROM katalog_iskljuceno')).rows.map((x) => x.kljuc));

  const markaPoSlugu = new Map(marke.map((m) => [m.slug, m]));
  const modelPoKljucu = new Map(modeli.map((m) => [`${m.marka_id}|${m.slug}`, m]));
  // stanje prije izmjena: stari model po nazivu → id (za "stari" u listi)
  const stariModel = new Map(modeli.map((m) => [`${m.marka_id}|${m.slug}`, m.id]));
  // Sačuvaj veze i pri prelasku direktno s prvog grupnog kataloga.
  const uListi = new Set(lista.map(kljucListe));
  const naslijedjene = stare.filter(r => {
    if (!r.stari || uListi.has(kljucListe(r)) || gens.some(g=>g.kljuc_liste === kljucListe(r))) return false;
    const marka = markaPoSlugu.get(slugify(r.marka));
    const model = stariModel.get(`${marka?.id}|${slugify(r.stari[0])}`);
    return gens.some(g=>g.model_id===model && g.naziv===r.stari[1] && !g.kljuc_liste);
  });
  lista = [...lista, ...naslijedjene];
  const preimenuj = preimenovanjaModela(lista);
  const iskoristene = new Set();

  async function markaId(naziv) {
    const slug = slugify(naziv);
    let m = markaPoSlugu.get(slug);
    if (!m) {
      const { rows: [n] } = await db.query(
        `INSERT INTO marke (naziv, slug) VALUES ($1,$2)
         ON CONFLICT (slug) DO UPDATE SET naziv = EXCLUDED.naziv RETURNING id, naziv, slug`, [naziv, slug]);
      m = n; markaPoSlugu.set(slug, m); rez.marki++;
    }
    return m.id;
  }

  async function modelId(marka, mId, naziv) {
    const slug = slugify(naziv);
    const k = `${mId}|${slug}`;
    let mo = modelPoKljucu.get(k);
    if (mo) {
      if (mo.naziv !== naziv && !mo.rucno) await db.query('UPDATE modeli SET naziv = $2 WHERE id = $1', [mo.id, naziv]);
      return mo.id;
    }
    // stari grupni model koji postaje ovaj model
    for (const [stari, novi] of preimenuj) {
      const [markaSlug, stariSlug] = stari.split('|');
      if (novi !== naziv || markaSlug !== slugify(marka) || stariSlug === slug) continue;
      const postojeci = modelPoKljucu.get(`${mId}|${stariSlug}`);
      if (!postojeci || postojeci.rucno) continue;
      await db.query('UPDATE modeli SET naziv = $2, slug = $3 WHERE id = $1', [postojeci.id, naziv, slug]);
      modelPoKljucu.delete(`${mId}|${stariSlug}`);
      mo = { ...postojeci, naziv, slug };
      modelPoKljucu.set(k, mo); rez.preimenovanih_modela++;
      return mo.id;
    }
    const { rows: [n] } = await db.query(
      `INSERT INTO modeli (marka_id, naziv, slug) VALUES ($1,$2,$3)
       ON CONFLICT (marka_id, slug) DO UPDATE SET naziv = EXCLUDED.naziv RETURNING id, marka_id, naziv, slug`,
      [mId, naziv, slug]);
    modelPoKljucu.set(k, n); rez.modela++;
    return n.id;
  }

  function nadjiPostojecu(mId, moId, r) {
    if (r.stari) {
      const staroId = stariModel.get(`${mId}|${slugify(r.stari[0])}`);
      const g = staroId && gens.find((x) => !iskoristene.has(x.id) && x.model_id === staroId
        && slugify(x.naziv) === slugify(r.stari[1]));
      if (g) return g;
    }
    const slug = slugGeneracije(r.naziv, r.od, r.do);
    return gens.find((x) => !iskoristene.has(x.id) && x.model_id === moId
      && (slugify(x.naziv) === slugify(r.naziv) || x.slug === slug)) || null;
  }

  for (const r of lista) {
    const kljuc = kljucListe(r);
    const mSlug = slugify(r.marka);
    if (iskljuceno.has(kljucIskljucenja.marka(mSlug)) || iskljuceno.has(kljucIskljucenja.model(mSlug, slugify(r.model)))
      || iskljuceno.has(kljucIskljucenja.generacija(kljuc))) { rez.iskljucenih++; continue; }
    // generacija koju je admin uredio ili premjestio nađe se po ključu liste
    const vezana = gens.find((x) => !iskoristene.has(x.id) && x.kljuc_liste === kljuc);
    if (vezana?.rucno) {
      iskoristene.add(vezana.id); rez.rucnih++;
      continue;
    }
    const mId = await markaId(r.marka);
    const moId = await modelId(r.marka, mId, r.model);
    const nazivi = r.nazivi || [];
    const provjeriti = r.provjeriti === true;
    const g = vezana || nadjiPostojecu(mId, moId, r);
    if (g?.rucno) {
      // ručno uređena prije nego što je dobila ključ: samo je veži za red liste
      iskoristene.add(g.id); rez.rucnih++;
      if (g.kljuc_liste !== kljuc) await db.query('UPDATE generacije SET kljuc_liste = $2 WHERE id = $1', [g.id, kljuc]);
      g.kljuc_liste = kljuc;
      continue;
    }
    if (g) {
      iskoristene.add(g.id);
      // isti slug već postoji u ciljnom modelu: dodaj id da ostane jedinstven
      let slug = g.slug;
      if (g.model_id !== moId && gens.some((x) => x.id !== g.id && x.model_id === moId && x.slug === slug)) slug = `${slug}-${g.id}`;
      await db.query(
        `UPDATE generacije SET model_id = $2, naziv = $3, kod = $4, od_god = $5, do_god = $6,
           nazivi_izvora = $7, provjeriti = $8, slug = $9, kljuc_liste = $10 WHERE id = $1`,
        [g.id, moId, r.naziv, r.kod, r.od, r.do, nazivi, provjeriti, slug, kljuc]);
      g.model_id = moId; g.naziv = r.naziv; g.slug = slug; g.kljuc_liste = kljuc;
      rez.azuriranih++;
    } else {
      const slug = slugGeneracije(r.naziv, r.od, r.do);
      const { rows: [n] } = await db.query(
        `INSERT INTO generacije (model_id, naziv, kod, od_god, do_god, slug, nazivi_izvora, provjeriti, kljuc_liste)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (model_id, slug) DO UPDATE SET naziv = EXCLUDED.naziv, kod = EXCLUDED.kod,
           od_god = EXCLUDED.od_god, do_god = EXCLUDED.do_god,
           nazivi_izvora = EXCLUDED.nazivi_izvora, provjeriti = EXCLUDED.provjeriti, kljuc_liste = EXCLUDED.kljuc_liste
           WHERE NOT generacije.rucno
         RETURNING id, model_id, naziv, slug`,
        [moId, r.naziv, r.kod, r.od, r.do, slug, nazivi, provjeriti, kljuc]);
      if (!n) { rez.rucnih++; continue; } // isti slug već drži ručno uređena generacija
      iskoristene.add(n.id);
      if (!gens.some((x) => x.id === n.id)) gens.push({ ...n, kljuc_liste: kljuc, rucno: false });
      rez.novih++;
    }
  }
  return rez;
}
