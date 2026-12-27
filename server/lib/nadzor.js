import { ZIV, ZIVO_SATI } from './zivo.js';

const prag = 300;
const uzorak = [];
let pozicija = 0;
const rute = new Map([['/dijelovi','Dijelovi'],['/donori','Vozila'],['/tockovi','Točkovi'],
  ['/filteri','Filteri'],['/donori/opcije','Modeli vozila'],['/tockovi/opcije','Mjere točkova']]);

// Ne pohranjujemo tekst pretrage, URL, korisnika ni IP.
export function mjeriPretragu(req, res, next) {
  const ruta = rute.get(req.path);
  if (!ruta || req.method !== 'GET') return next();
  const pocetak = performance.now();
  const filteri = ['oznaka','model','tip','q','generacija','marka','donor','gorivo','tocak','grad','sort','strana','pregled']
    .filter(k => req.query[k]).join(', ');
  res.once('finish', () => {
    uzorak[pozicija] = { ruta, filteri, vrijeme:Date.now(), ms:Math.round(performance.now()-pocetak), status:res.statusCode };
    pozicija = (pozicija + 1) % 2000;
  });
  next();
}

export function pregled(redovi = uzorak, sada = Date.now()) {
  const lista = redovi.filter(x => x.vrijeme >= sada - 3600000);
  const statistika = stavke => {
    const ms = stavke.map(x => x.ms).sort((a,b) => a-b);
    return { broj:ms.length, prosjek:ms.length ? Math.round(ms.reduce((a,b)=>a+b,0)/ms.length) : null,
      p95:ms[Math.ceil(ms.length*0.95)-1] ?? null, spori:ms.filter(x=>x>prag).length,
      greske:stavke.filter(x=>x.status>=400).length };
  };
  return { ...statistika(lista), prag,
    rute:[...rute.values()].map(ruta=>({ruta,...statistika(lista.filter(x=>x.ruta===ruta))})).filter(x=>x.broj),
    najsporiji:lista.filter(x=>x.ms>prag).sort((a,b)=>b.ms-a.ms).slice(0,15) };
}

export async function nadzor(q) {
  const indeksi = ['idx_ponuda_generacija','idx_ponuda_otpad','idx_ponuda_model_trgm',
    'idx_ponuda_opis_trgm','idx_ponuda_oem_trgm','idx_dijelovi_interna','idx_dijelovi_oem',
    'idx_drugi_oem_pocetak','idx_dijelovi_javni_tip_norm','idx_tockovi_ponuda','idx_ponuda_novo'];
  const [stanje, sinhronizacija] = await Promise.all([
    q(`SELECT ime, i.indisvalid AND i.indisready AS spreman FROM unnest($1::text[]) ime
      LEFT JOIN pg_index i ON i.indexrelid=to_regclass(ime) AND i.indrelid='dijelovi'::regclass`, [indeksi]),
    q(`SELECT o.id, o.naziv, o.stanje_potvrdjeno, ${ZIV()} AS svjez,
      nullif(o.izvor_greska,'') IS NOT NULL AS greska FROM otpadi o WHERE o.odobren
      ORDER BY greska DESC, svjez, o.stanje_potvrdjeno NULLS FIRST, o.id`)
  ]);
  return { ...pregled(), indeksi:stanje.rows, otpadi:sinhronizacija.rows, sati:ZIVO_SATI() };
}

// Ista šifra kod dva otpada ili isti OEM na dva dijela nisu dokaz duplikata.
export async function duplikati(q, otpad, vrsta, strana) {
  const kljuc = vrsta === 'slika' ? "nullif(btrim(slike[1]),'')" : "nullif(lower(btrim(spec->>'interna_sifra')),'')";
  const { rows } = await q(`WITH grupe AS MATERIALIZED (
    SELECT otpad_id, (array_agg(id ORDER BY id DESC))[1:10] ids, count(*)::int broj, max(id) zadnji
    FROM dijelovi WHERE ($1::int IS NULL OR otpad_id=$1) AND status='aktivan' AND kolicina>0 AND ${kljuc} IS NOT NULL
    GROUP BY otpad_id, ${kljuc}${vrsta==='slika' ? ', lower(btrim(naziv))' : ''}
    HAVING count(*)>1
  ), stranica AS (SELECT * FROM grupe ORDER BY zadnji DESC LIMIT 20 OFFSET $2)
  SELECT (SELECT count(*)::int FROM grupe) ukupno,
    coalesce(json_agg(json_build_object('otpad_id',s.otpad_id,'otpad',o.naziv,'broj',s.broj,'oglasi',(
      SELECT json_agg(json_build_object('id',d.id,'naziv',d.naziv,'slika',d.slike[1],
        'sifra',d.spec->>'interna_sifra','oem',d.oem,'cijena',d.cijena_km) ORDER BY d.id DESC)
        FROM dijelovi d WHERE d.id=ANY(s.ids)
    )) ORDER BY s.zadnji DESC),'[]'::json) grupe FROM stranica s JOIN otpadi o ON o.id=s.otpad_id`, [otpad,(strana-1)*20]);
  return rows[0];
}
