// Usklađuje marke, modele i generacije s listom iz db/katalog-generacije.json.
// Ništa ne briše: postojeće generacije zadržavaju id i slug (linkovi i dijelovi ostaju),
// mijenjaju se samo naziv, kod, godine, model i nazivi iz programa otpada.
// Stari grupni modeli ("Audi A4, S4", "206 / 207 / 208") preimenuju se u novi model,
// a generacije koje pripadaju drugim modelima prebace se tamo.
import { readFileSync } from 'node:fs';
import { slugify } from './util.js';
import { preimenovanjaModela, slugGeneracije } from './generacije.js';

export function ucitajListu() {
  return JSON.parse(readFileSync(new URL('../db/katalog-generacije.json', import.meta.url), 'utf8'));
}

export async function uskladiGeneracije(db, lista = ucitajListu()) {
  const rez = { marki: 0, modela: 0, preimenovanih_modela: 0, novih: 0, azuriranih: 0 };
  const { rows: marke } = await db.query('SELECT id, naziv, slug FROM marke');
  const { rows: modeli } = await db.query('SELECT id, marka_id, naziv, slug FROM modeli');
  const { rows: gens } = await db.query('SELECT id, model_id, naziv, slug FROM generacije');

  const markaPoSlugu = new Map(marke.map((m) => [m.slug, m]));
  const modelPoKljucu = new Map(modeli.map((m) => [`${m.marka_id}|${m.slug}`, m]));
  // stanje prije izmjena: stari model po nazivu → id (za "stari" u listi)
  const stariModel = new Map(modeli.map((m) => [`${m.marka_id}|${m.slug}`, m.id]));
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
      if (mo.naziv !== naziv) await db.query('UPDATE modeli SET naziv = $2 WHERE id = $1', [mo.id, naziv]);
      return mo.id;
    }
    // stari grupni model koji postaje ovaj model
    for (const [stari, novi] of preimenuj) {
      const [markaSlug, stariSlug] = stari.split('|');
      if (novi !== naziv || markaSlug !== slugify(marka) || stariSlug === slug) continue;
      const postojeci = modelPoKljucu.get(`${mId}|${stariSlug}`);
      if (!postojeci) continue;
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
    const mId = await markaId(r.marka);
    const moId = await modelId(r.marka, mId, r.model);
    const nazivi = r.nazivi || [];
    const provjeriti = r.provjeriti === true;
    const g = nadjiPostojecu(mId, moId, r);
    if (g) {
      iskoristene.add(g.id);
      // isti slug već postoji u ciljnom modelu: dodaj id da ostane jedinstven
      let slug = g.slug;
      if (g.model_id !== moId && gens.some((x) => x.id !== g.id && x.model_id === moId && x.slug === slug)) slug = `${slug}-${g.id}`;
      await db.query(
        `UPDATE generacije SET model_id = $2, naziv = $3, kod = $4, od_god = $5, do_god = $6,
           nazivi_izvora = $7, provjeriti = $8, slug = $9 WHERE id = $1`,
        [g.id, moId, r.naziv, r.kod, r.od, r.do, nazivi, provjeriti, slug]);
      g.model_id = moId; g.naziv = r.naziv; g.slug = slug;
      rez.azuriranih++;
    } else {
      const slug = slugGeneracije(r.naziv, r.od, r.do);
      const { rows: [n] } = await db.query(
        `INSERT INTO generacije (model_id, naziv, kod, od_god, do_god, slug, nazivi_izvora, provjeriti)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (model_id, slug) DO UPDATE SET naziv = EXCLUDED.naziv, kod = EXCLUDED.kod,
           od_god = EXCLUDED.od_god, do_god = EXCLUDED.do_god,
           nazivi_izvora = EXCLUDED.nazivi_izvora, provjeriti = EXCLUDED.provjeriti
         RETURNING id, model_id, naziv, slug`,
        [moId, r.naziv, r.kod, r.od, r.do, slug, nazivi, provjeriti]);
      iskoristene.add(n.id);
      if (!gens.some((x) => x.id === n.id)) gens.push(n);
      rez.novih++;
    }
  }
  return rez;
}
