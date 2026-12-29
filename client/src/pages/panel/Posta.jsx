// Panel otpada: brza pošta i težine tipova
import { useEffect, useState, useRef } from 'react';
import { api } from '../../api.js';
import { useApp } from '../../store.jsx';
import { Ucitavanje } from '../../components/Zajednicko.jsx';
import * as I from '../../components/Ikone.jsx';


// ---------- Profil ----------

// Cjenovnik brze pošte: pošta → razredi "do X kg = Y KM"
const preporuceniRazredi = [1, 2, 5, 10, 20, 30, 50];

const noviRazred = () => ({ do_kg: '', cijena_km: '' });

const novaPosta = () => ({ naziv: '', razredi: [noviRazred()] });


function CjenovnikPoste() {
  const { obavijest } = useApp();
  const [sluzbe, setSluzbe] = useState(null);
  const [greska, setGreska] = useState('');
  const [izmjena, setIzmjena] = useState(false);

  const [poste, setPoste] = useState([]);
  useEffect(() => {
    Promise.all([api('/moj-otpad/postarina'), api('/moj-otpad/poste')]).then(([s, lista]) => {
      setPoste(lista);
      setSluzbe(s.length ? s.map(x => ({ naziv:x.naziv, razredi:x.razredi.map(r => ({
        do_kg:String(r.do_kg), cijena_km:String(r.cijena_km)
      })) })) : [novaPosta()]);
    }).catch(() => setGreska('Učitavanje cjenovnika nije uspjelo. Osvježite stranicu.'));
  }, []);
  if (!sluzbe) return greska ? <div role="alert" className="greska">{greska}</div> : <Ucitavanje />;
  const slobodne = poste.filter(naziv => !sluzbe.some(s => s.naziv === naziv));

  const mijenjaj = (fn) => { setSluzbe((s) => fn(structuredClone(s))); setIzmjena(true); };
  const setPolje = (i, j, k, v) => mijenjaj((s) => { s[i].razredi[j][k] = v; return s; });

  async function snimi() {
    setGreska('');
    try {
      const r = await api('/moj-otpad/postarina', { metoda: 'PUT', tijelo: { sluzbe } });
      setSluzbe(r.length ? r.map((x) => ({ naziv: x.naziv, razredi: x.razredi.map((y) => ({ do_kg: String(y.do_kg), cijena_km: String(y.cijena_km) })) })) : [novaPosta()]);
      setIzmjena(false);
      obavijest('Cjenovnik snimljen');
    } catch (e) { setGreska(e.message); }
  }

  return (
    <div className="kartica kartica-tijelo" style={{ marginBottom: 12 }}>
      <h2>Brza pošta</h2>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Izaberite pošte s kojima šaljete i cijenu za svaki razred težine. Sajt sabere težinu dijelova u paketu i kupcu pokaže tačnu poštarinu.
      </p>
      {sluzbe.map((s, i) => (
        <div key={i} className="posta-blok">
          <div className="posta-zaglavlje">
            <select className="unos" style={{minWidth:0}} aria-label={`Brza pošta ${i + 1}`} value={s.naziv}
              onChange={e => { const naziv = e.target.value; mijenjaj(x => { x[i].naziv = naziv; return x; }); }}>
              <option value="" disabled>{poste.length ? 'Izaberite poštu' : 'Nema dostupnih pošta'}</option>
              {s.naziv && !poste.includes(s.naziv) && <option value={s.naziv}>{s.naziv} (postojeća)</option>}
              {poste.filter(n => n === s.naziv || slobodne.includes(n)).map(n => <option key={n}>{n}</option>)}
            </select>
            <button type="button" className="ikona-dugme" aria-label="Obriši poštu" title="Obriši poštu"
              onClick={() => mijenjaj((x) => { x.splice(i, 1); return x.length ? x : [novaPosta()]; })}><I.Zatvori /></button>
          </div>
          {s.razredi.every(r => !r.do_kg.trim() && !r.cijena_km.trim()) &&
            <button type="button" className="dugme obrub malo" onClick={() => mijenjaj(x => {
              x[i].razredi = preporuceniRazredi.map(kg => ({ do_kg: String(kg), cijena_km: '' }));
              return x;
            })}>Unesi preporučene razrede</button>}
          {s.razredi.map((r, j) => (
            <div key={j} className="razred">
              <span className="tiho">do</span>
              <input className="unos" inputMode="decimal" value={r.do_kg} onChange={(e) => setPolje(i, j, 'do_kg', e.target.value)} aria-label="do kg" />
              <span className="tiho">kg</span>
              <input className="unos" inputMode="decimal" value={r.cijena_km} onChange={(e) => setPolje(i, j, 'cijena_km', e.target.value)} aria-label="cijena KM" />
              <span className="tiho">KM</span>
              <button type="button" className="ikona-dugme malo-x" aria-label="Obriši red"
                onClick={() => mijenjaj((x) => { x[i].razredi.splice(j, 1); if (!x[i].razredi.length) x[i].razredi.push(noviRazred()); return x; })}><I.Zatvori /></button>
            </div>
          ))}
          <button type="button" className="dugme obrub malo" onClick={() => mijenjaj((x) => { x[i].razredi.push(noviRazred()); return x; })}>+ Dodaj težinu</button>
        </div>
      ))}
      <div className="akcije">
        <button type="button" className="dugme sekundarno" onClick={() => mijenjaj((x) => [...x, novaPosta()])} disabled={!slobodne.length || sluzbe.some(s => !s.naziv)}>+ Dodaj poštu</button>
        <button type="button" className="dugme" onClick={snimi} disabled={!izmjena}>Snimi cjenovnik</button>
      </div>
      {greska && <div className="greska">{greska}</div>}
    </div>
  );
}


// ---------- Stranica: Brza pošta ----------

function StranicaPosta() {
  return (
    <>
      <CjenovnikPoste />
      <TezineTipova />
      <div className="info">
        Bez poznate težine ili odgovarajuće tarife dostava je po dogovoru. Poštarinu možete naknadno upisati na narudžbi.
      </div>
    </>
  );
}


function TezineTipova() {
  const { obavijest } = useApp();
  const [snima, setSnima] = useState(false);
  const [snimljeno, setSnimljeno] = useState(false);
  const traka = useRef(null);
  const [podaci, setPodaci] = useState(null);
  const [izmjene, setIzmjene] = useState({});
  const [filter, setFilter] = useState('');
  const [samoMoji, setSamoMoji] = useState(false);
  const [greska, setGreska] = useState('');
  const ucitaj = () => api('/moj-otpad/tezine').then((r) => { setPodaci(r); setIzmjene({}); }).catch(() => {});
  useEffect(() => { ucitaj(); }, []);
  if (!podaci) return null;

  if (snimljeno) return (
    <div className="kartica kartica-tijelo nar-red" style={{ marginTop: 12 }}>
      <strong role="status">✓ Težine su snimljene.</strong>
      <button className="dugme obrub malo" disabled={snima} onClick={() => setSnimljeno(false)}>Uredi težine</button>
    </div>
  );

  const vrijednost = (t) => (t.id in izmjene ? izmjene[t.id] : t.moja_kg != null ? String(Number(t.moja_kg)) : '');
  const broj = Object.keys(izmjene).length;
  async function snimi() {
    if (snima || !broj) return;
    setSnima(true);
    setGreska('');
    try {
      // Server prihvata do 500 izmjena po zahtjevu.
      const unosi = Object.entries(izmjene);
      for (let i = 0; i < unosi.length; i += 500) {
        const tezine = Object.fromEntries(unosi.slice(i, i + 500));
        await api('/moj-otpad/tezine', { metoda: 'PUT', tijelo: { tezine } });
      }
      if (!traka.current) return;
      setSnimljeno(true);
      setFilter('');
      setSamoMoji(false);
      obavijest('Težine su snimljene.');
      window.scrollTo({ top: 0, behavior: 'instant' });
      await ucitaj();
    } catch (e) { setGreska(e.message); }
    finally { setSnima(false); }
  }

  const f = filter.trim().toLowerCase();
  const lista = podaci.tipovi.filter((t) =>
    (!f || t.naziv.toLowerCase().includes(f) || (t.kategorija || '').toLowerCase().includes(f)) &&
    (!samoMoji || t.dijelova > 0 || t.moja_kg != null));
  const preporuke = lista.filter(t => vrijednost(t).trim() === '' && Number(t.standard_kg) > 0);
  function unesiPreporuceno() {
    const nove = { ...izmjene };
    for (const t of preporuke) nove[t.id] = String(Number(t.standard_kg));
    setIzmjene(nove);
  }
  const grupe = lista.reduce((a, t) => { (a[t.kategorija || 'Ostalo'] ||= []).push(t); return a; }, {});

  return (
    <div className="kartica kartica-tijelo" style={{ marginTop: 12 }}>
      <h2>Težine tipova dijelova</h2>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Po težini se bira razred u cjenovniku pošte. Upišite koliko kod vas teži spakovan dio. Prazno polje znači da važi standardna težina (siva).
        {podaci.bez_tezine > 0 && <> Dijelova bez tipa i težine: <b>{podaci.bez_tezine}</b>.</>}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <input className="unos" style={{ flex: 1, minWidth: 160 }} placeholder="Traži tip, npr. letva" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="cekiranje"><input type="checkbox" checked={samoMoji} onChange={(e) => setSamoMoji(e.target.checked)} />Samo tipovi koje imam</label>
      </div>
      <button type="button" className="dugme obrub malo" onClick={unesiPreporuceno}
        disabled={snima || !preporuke.length}>Unesi preporučeno ({preporuke.length})</button>
      <p className="tiho malo">Popunjava samo prazna polja prikazanih tipova.</p>
      {Object.entries(grupe).map(([g, tipovi]) => (
        <div key={g} className="grupa-tezina">
          <div className="grupa-tezina-naslov">{g}</div>
          {tipovi.map((t) => {
            const v = vrijednost(t);
            return (
              <div key={t.id} className={`tezina-red ${v !== '' ? 'moja' : ''}`}>
                <span className="tezina-naziv">{t.naziv}{t.dijelova > 0 && <small> · {t.dijelova} kom</small>}</span>
                <input className="unos" inputMode="decimal" disabled={snima} value={v} placeholder={String(Number(t.standard_kg))}
                  aria-label={`Težina: ${t.naziv}`}
                  onChange={(e) => setIzmjene({ ...izmjene, [t.id]: e.target.value })} />
                <span className="tiho">kg</span>
              </div>
            );
          })}
        </div>
      ))}
      {!lista.length && <p className="tiho">Nema tipova za ovu pretragu.</p>}
      <div ref={traka} className="snimi-traka" style={{ flexWrap: 'wrap' }}>
        {greska && <div role="alert" className="greska" style={{width:'100%'}}>{greska}</div>}
        <button className="dugme" onClick={snimi} disabled={snima || !broj}>{snima ? 'Snimam…' : broj ? `Snimi težine (${broj})` : 'Snimi težine'}</button>
        {broj > 0 && <button className="dugme obrub" disabled={snima} onClick={() => setIzmjene({})}>Poništi</button>}
      </div>
    </div>
  );
}

export default StranicaPosta;
