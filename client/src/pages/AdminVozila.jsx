import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Modal, Ucitavanje } from '../components/Zajednicko.jsx';
import { normalno } from '../components/Izbor.jsx';

const NASLOV = {
  marka: ['Nova marka', 'Uredi marku', 'Obriši marku'],
  model: ['Novi model', 'Uredi model', 'Obriši model'],
  generacija: ['Nova generacija', 'Uredi generaciju', 'Obriši generaciju'],
};

const godine = (g) => `${g.od_god ?? '?'}–${g.do_god ?? 'danas'}`;

// Marke, modeli i generacije. Ručne izmjene ponovni seed liste vozila ne mijenja.
export default function AdminVozila({ markaId, setMarkaId }) {
  const [marke, setMarke] = useState(null);
  const [odgovor, setOdgovor] = useState(null);
  const detalji = odgovor?.id === markaId ? odgovor.data : null;
  const [filter, setFilter] = useState('');
  const [forma, setForma] = useState(null);   // { vrsta, id?, obrisi?, ...polja }
  const [greska, setGreska] = useState('');
  const [poruka, setPoruka] = useState('');
  const [radi, setRadi] = useState(false);

  async function ucitajMarke() {
    const lista = await api('/admin/vozila');
    setMarke(lista);
    return lista;
  }
  async function ucitajMarku(signal) {
    const id = markaId;
    if (!id) { setOdgovor(null); return; }
    const data = await api(`/admin/vozila/${id}`, { signal });
    if (!signal?.aborted) setOdgovor({ id, data });
  }
  useEffect(() => { ucitajMarke().catch((e) => setGreska(e.message)); }, []);
  useEffect(() => {
    setFilter('');
    const c = new AbortController();
    setGreska('');
    ucitajMarku(c.signal).catch(e => { if (!c.signal.aborted) setGreska(e.message); });
    return () => c.abort();
  }, [markaId]);

  function zatvori() { setForma(null); setGreska(''); }

  async function snimi(e) {
    e.preventDefault();
    setRadi(true); setGreska('');
    try {
      const r = await api('/admin/vozila', { metoda: 'POST', tijelo: forma });
      setPoruka(forma.obrisi ? 'Obrisano.' : forma.vrati_listu ? 'Pri sljedećem seedu generacija dobija podatke iz liste.' : 'Snimljeno.');
      setForma(null);
      await ucitajMarke();
      if (forma.vrsta === 'marka' && !forma.id) setMarkaId(String(r.id));
      else if (forma.vrsta === 'marka' && forma.obrisi) setMarkaId('', true);
      else await ucitajMarku();
    } catch (err) { setGreska(err.message); }
    finally { setRadi(false); }
  }

  const polje = (k) => (e) => setForma({ ...forma, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const urediGeneraciju = (g, mo) => setForma({
    vrsta: 'generacija', id: g.id, model_id: mo.id, naziv: g.naziv, kod: g.kod || '', od_god: g.od_god ?? '', do_god: g.do_god ?? '',
    nazivi_izvora: (g.nazivi_izvora || []).join(', '), provjeriti: !!g.provjeriti, rucno: g.rucno, iz_liste: g.iz_liste, dijelova: g.dijelova,
  });

  if (!marke) return greska ? <div role="alert" className="greska">{greska}</div> : <Ucitavanje />;
  const f = normalno(filter);
  const modeli = (detalji?.modeli || []).map((mo) => ({
    ...mo,
    generacije: !f || normalno(mo.naziv).includes(f) ? mo.generacije
      : mo.generacije.filter((g) => [g.naziv, g.kod, ...(g.nazivi_izvora || [])].some((x) => x && normalno(x).includes(f))),
  })).filter((mo) => !f || normalno(mo.naziv).includes(f) || mo.generacije.length);
  const marka = marke.find((m) => String(m.id) === String(markaId));

  return (
    <section className="kartica kartica-tijelo">
      <div className="traka">
        <h2 style={{ margin: 0 }}>Vozila ({marke.length} marki)</h2>
        <button className="dugme malo" onClick={() => setForma({ vrsta: 'marka', naziv: '' })}>+ Nova marka</button>
      </div>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Ovdje ispravljate marku, model, generaciju, godine i facelift. Ono što izmijenite ostaje i kad se lista vozila ponovo učita,
        a obrisano se ne vraća. Generacija s dijelovima se ne može obrisati, samo ispraviti.
      </p>
      {poruka && !forma && <div className="uspjeh">{poruka}</div>}
      {greska && !forma && <div role="alert" className="greska">{greska}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <select className="unos" style={{ flex: '1 1 200px' }} value={markaId} onChange={(e) => { setPoruka(''); setMarkaId(e.target.value); }}>
          <option value="">Izaberi marku</option>
          {marke.map((m) => <option key={m.id} value={m.id}>{m.naziv} ({m.modela} mod., {m.generacija} gen.)</option>)}
        </select>
        {marka && <>
          <button className="dugme obrub malo" onClick={() => setForma({ vrsta: 'marka', id: marka.id, naziv: marka.naziv })}>Uredi marku</button>
          <button className="dugme obrub malo" onClick={() => setForma({ vrsta: 'model', marka_id: marka.id, naziv: '' })}>+ Model</button>
          <button className="dugme opasno malo" onClick={() => setForma({ vrsta: 'marka', id: marka.id, naziv: marka.naziv, obrisi: true })}>Obriši marku</button>
        </>}
      </div>
      {markaId && !detalji && <Ucitavanje />}
      {detalji && <>
        <input type="search" className="unos" placeholder="Traži model, generaciju, kod ili naziv iz programa" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {!modeli.length && <p>{filter ? 'Nema rezultata.' : 'Marka nema modela.'}</p>}
        {modeli.map((mo) => (
          <details className="admin-model" key={mo.id}>
            <summary>
              <strong>{mo.naziv} {mo.rucno && <span title="Ručno uređeno">✎</span>}</strong>
              <span className="tiho malo">Gen. ({mo.generacije.length})</span>
            </summary>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', borderBottom: '2px solid var(--linija)', paddingBottom: 6 }}>
              <button className="dugme obrub malo" onClick={() => setForma({ vrsta: 'model', id: mo.id, naziv: mo.naziv })}>Uredi</button>
              <button className="dugme obrub malo" onClick={() => setForma({ vrsta: 'generacija', model_id: mo.id, naziv: '', kod: '', od_god: '', do_god: '', nazivi_izvora: '', provjeriti: false })}>+ Generacija</button>
              <button className="dugme opasno malo" onClick={() => setForma({ vrsta: 'model', id: mo.id, naziv: mo.naziv, obrisi: true })}>×</button>
            </div>
            {mo.generacije.map((g) => (
              <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 0', borderBottom: '1px solid var(--linija)' }}>
                <div style={{ flex: '1 1 220px', overflowWrap: 'anywhere' }}>
                  <b>{g.naziv}</b>{g.kod && <span className="tiho"> · {g.kod}</span>} <span>{godine(g)}</span>
                  {g.provjeriti && <span className="oznaka-stanja" style={{ background: '#fff4e0', color: '#9a5b00', marginLeft: 6 }}>provjeriti</span>}
                  {g.rucno && <span className="tiho malo" title="Ručno uređeno, seed ne mijenja"> ✎</span>}
                  <div className="tiho malo">
                    {g.dijelova} dijelova{g.nazivi_izvora?.length ? ` · iz programa: ${g.nazivi_izvora.join(', ')}` : ''}
                  </div>
                </div>
                <button className="dugme obrub malo" onClick={() => urediGeneraciju(g, mo)}>Uredi</button>
                <button className="dugme opasno malo" onClick={() => setForma({ vrsta: 'generacija', id: g.id, naziv: g.naziv, obrisi: true, dijelova: g.dijelova })}>×</button>
              </div>
            ))}
          </details>
        ))}
      </>}

      {forma && (
        <Modal naslov={forma.vrati_listu ? 'Vrati podatke iz liste' : NASLOV[forma.vrsta][forma.obrisi ? 2 : forma.id ? 1 : 0]} onZatvori={zatvori}>
          <form onSubmit={snimi}>
            {forma.vrati_listu ? <p>Ručne izmjene ove generacije zamijeniće podaci iz liste vozila pri sljedećem učitavanju liste (seed).</p> : forma.obrisi ? <p>
              Obrisati „{forma.naziv}“? Ponovno učitavanje liste vozila ga neće vratiti.
              {forma.dijelova > 0 && <> Na ovu generaciju je vezano {forma.dijelova} dijelova u prodaji, pa brisanje neće proći.</>}
            </p> : <>
              <label className="oznaka">Naziv</label>
              <input className="unos" required maxLength={80} value={forma.naziv} onChange={polje('naziv')}
                placeholder={forma.vrsta === 'generacija' ? 'npr. Golf VII facelift' : forma.vrsta === 'model' ? 'npr. Golf' : 'npr. Volkswagen'} />
              {forma.vrsta === 'generacija' && <>
                <div className="red-polja">
                  <div><label className="oznaka">Od godine</label>
                    <input className="unos" required inputMode="numeric" maxLength={4} value={forma.od_god} onChange={polje('od_god')} /></div>
                  <div><label className="oznaka">Do godine (prazno = danas)</label>
                    <input className="unos" inputMode="numeric" maxLength={4} value={forma.do_god} onChange={polje('do_god')} /></div>
                  <div><label className="oznaka">Tvornička oznaka</label>
                    <input className="unos" maxLength={40} value={forma.kod} onChange={polje('kod')} placeholder="npr. 5G" /></div>
                </div>
                {forma.id && detalji && <>
                  <label className="oznaka">Model</label>
                  <select className="unos" value={forma.model_id} onChange={polje('model_id')}>
                    {detalji.modeli.map((mo) => <option key={mo.id} value={mo.id}>{mo.naziv}</option>)}
                  </select>
                </>}
                <label className="oznaka">Nazivi iz programa otpada, odvojeni zarezom</label>
                <input className="unos" value={forma.nazivi_izvora} onChange={polje('nazivi_izvora')} placeholder="npr. Golf 7, Golf VII" />
                <div className="tiho malo">Po ovim nazivima uvoz dijelova prepoznaje generaciju.</div>
                <label className="malo" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  <input type="checkbox" checked={!!forma.provjeriti} onChange={polje('provjeriti')} /> Godine treba još provjeriti
                </label>
              </>}
            </>}
            {greska && <div role="alert" className="greska">{greska}</div>}
            <button className={forma.obrisi ? 'dugme opasno puno' : 'dugme puno'} disabled={radi} style={{ marginTop: 14 }}>
              {forma.obrisi ? 'Potvrdi brisanje' : forma.vrati_listu ? 'Potvrdi' : 'Snimi'}
            </button>
            {forma.vrsta === 'generacija' && forma.id && !forma.obrisi && forma.rucno && forma.iz_liste && (
              <button type="button" className="dugme obrub puno" disabled={radi} style={{ marginTop: 8 }}
                onClick={() => setForma({ vrsta: 'generacija', id: forma.id, vrati_listu: true })}>
                Vrati podatke iz liste
              </button>
            )}
          </form>
        </Modal>
      )}
    </section>
  );
}
