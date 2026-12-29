import { useEffect, useState } from 'react';
import { Ucitavanje, Modal } from '../../components/Zajednicko.jsx';

export default function Posta({ api }) {
  return <div className="admin-posta"><BrzePoste api={api} /><TipoviDijelova api={api} /></div>;
}

// Tipovi dijelova i njihove težine (za obračun poštarine)
function TipoviDijelova({ api }) {
  const [broj, prikazi] = useState(60);
  const [podaci, setPodaci] = useState(null);
  const [kategorije, setKategorije] = useState([]);
  const [filter, setFilter] = useState('');
  const [uredi, setUredi] = useState(null);   // {id?, naziv, tezina_kg, kategorija_id, kljucne}
  const [poruka, setPoruka] = useState(null);
  const [greska, setGreska] = useState('');
  async function ucitaj() {
    setGreska('');
    try {
      const odgovor = await api('/admin/tipovi');
      if (!Array.isArray(odgovor?.tipovi)) throw new Error('Neispravan odgovor servera.');
      setPodaci(odgovor);
    } catch (e) { setGreska(e.message); }
  }
  useEffect(() => { ucitaj(); api('/kategorije').then(setKategorije).catch(() => {}); }, []);
  if (greska) return <div role="alert" className="greska">
    Težine nisu učitane. {greska} <button className="dugme malo" onClick={ucitaj}>Pokušaj ponovo</button>
  </div>;
  if (!podaci) return <Ucitavanje />;

  async function snimi(e) {
    e.preventDefault(); setPoruka(null);
    try {
      const r = uredi.id
        ? await api(`/admin/tipovi/${uredi.id}`, { metoda: 'PUT', tijelo: uredi })
        : await api('/admin/tipovi', { metoda: 'POST', tijelo: uredi });
      setPoruka({ ok: true, t: `Snimljeno.${r.prepoznato ? ` Dijelova kojima je dodijeljen tip: ${r.prepoznato}.` : ''}` });
      setUredi(null); ucitaj();
    } catch (err) { setPoruka({ ok: false, t: err.message }); }
  }
  async function obrisi(t) {
    if (!confirm(`Obrisati tip "${t.naziv}"? Dijelovi ostaju, samo bez težine.`)) return;
    await api(`/admin/tipovi/${t.id}`, { metoda: 'DELETE' }); ucitaj();
  }
  async function prepoznaj() {
    const r = await api('/admin/tipovi/prepoznaj', { metoda: 'POST' });
    setPoruka({ ok: true, t: `Ponovo prepoznato: ${r.prepoznato} dijelova.` }); ucitaj();
  }

  const f = filter.toLowerCase();
  const lista = podaci.tipovi.filter((t) => !f || t.naziv.toLowerCase().includes(f) || (t.kategorija || '').toLowerCase().includes(f));
  return (
    <div className="kartica kartica-tijelo odjeljak">
      <div className="traka">
        <h2 style={{ margin: 0 }}>Težine za dostavu</h2>
        <button className="dugme malo" onClick={() => setUredi({ naziv: '', tezina_kg: '', kategorija_id: '', kljucne: '' })}>+ Novi tip</button>
      </div>
      <p className="tiho malo" style={{ marginTop: 0 }}>
        Težina tipa određuje poštarinu. Dio dobije tip sam, po nazivu i ključnim riječima.
        {podaci.bez_tipa > 0 && <> Dijelova u prodaji bez tipa: <b>{podaci.bez_tipa}</b>.</>}
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <input className="unos" style={{ flex: 1, minWidth: 180 }} placeholder="Traži tip" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="dugme obrub malo" style={{ height: 'auto' }} onClick={prepoznaj}>Ponovo prepoznaj sve dijelove</button>
      </div>
      {poruka && <div className={poruka.ok ? 'uspjeh' : 'greska'}>{poruka.t}</div>}
      <div className="tabela-omot">
        <table className="tabela">
          <thead><tr><th>Tip</th><th className="sakrij-mob">Grupa</th><th>Težina</th><th>Dijelova</th><th></th></tr></thead>
          <tbody>
            {!lista.length && <tr><td colSpan={5}>{filter ? 'Nema rezultata.' : 'Nema unesenih težina.'}</td></tr>}
            {lista.slice(0, broj).map((t) => (
              <tr key={t.id}>
                <td><b>{t.naziv}</b><div className="tiho malo">{(t.kljucne || []).join(', ')}</div></td>
                <td className="malo sakrij-mob">{t.kategorija || "—"}</td>
                <td style={{ whiteSpace: 'nowrap' }}><b>{Number(t.tezina_kg)} kg</b></td>
                <td>{t.dijelova}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="dugme obrub malo" onClick={() => setUredi({ ...t, kategorija_id: t.kategorija_id || '', kljucne: (t.kljucne || []).join(', ') })}>Uredi</button>{' '}
                  <button className="dugme opasno malo" onClick={() => obrisi(t)}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lista.length > broj && <button className="dugme obrub" onClick={() => prikazi(broj + 60)}>Prikaži još ({lista.length - broj})</button>}
      {uredi && (
        <Modal naslov={uredi.id ? 'Uredi tip' : 'Novi tip dijela'} onZatvori={() => setUredi(null)}>
          <form onSubmit={snimi}>
            <label className="oznaka">Naziv tipa</label>
            <input className="unos" value={uredi.naziv} onChange={(e) => setUredi({ ...uredi, naziv: e.target.value })} required placeholder="npr. Letva volana" />
            <div className="red-polja">
              <div><label className="oznaka">Težina (kg)</label>
                <input className="unos" inputMode="decimal" value={uredi.tezina_kg} onChange={(e) => setUredi({ ...uredi, tezina_kg: e.target.value })} required /></div>
              <div><label className="oznaka">Grupa</label>
                <select className="unos" value={uredi.kategorija_id} onChange={(e) => setUredi({ ...uredi, kategorija_id: e.target.value })}>
                  <option value="">—</option>
                  {kategorije.map((k) => <option key={k.id} value={k.id}>{k.naziv}</option>)}
                </select></div>
            </div>
            <label className="oznaka">Ključne riječi, odvojene zarezom (bez kvačica)</label>
            <input className="unos" value={uredi.kljucne} onChange={(e) => setUredi({ ...uredi, kljucne: e.target.value })} placeholder="npr. letva, volanska letva" />
            <div className="tiho malo">Dio dobije ovaj tip ako mu naziv sadrži riječ koja počinje ovako. Duža riječ ima prednost.</div>
            <button className="dugme puno" style={{ marginTop: 14 }}>Snimi</button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function BrzePoste({ api }) {
  const [poste, setPoste] = useState(null);
  const [naziv, setNaziv] = useState('');
  const [greska, setGreska] = useState('');
  const [snima, setSnima] = useState(false);
  useEffect(() => {
    api('/admin/poste').then(setPoste).catch(e => setGreska(e.message));
  }, [api]);

  async function snimi(p) {
    setSnima(true);
    setGreska('');
    try {
      const zapis = p
        ? await api('/admin/poste/' + p.id, { metoda: 'PUT', tijelo: { aktivna: !p.aktivna } })
        : await api('/admin/poste', { metoda: 'POST', tijelo: { naziv } });
      setPoste(lista => [...lista.filter(x => x.id !== zapis.id), zapis].sort((a,b) => a.naziv.localeCompare(b.naziv)));
      if (!p) setNaziv('');
    } catch (e) { setGreska(e.message); }
    finally { setSnima(false); }
  }
  return <section className="kartica kartica-tijelo">
    <h2>Brze pošte</h2>
    <p className="tiho malo">Otpadi biraju poštu sa ovog spiska i sami unose cijene. Skrivanje pošte ne mijenja postojeće cjenovnike.</p>
    <form className="upit-unos" onSubmit={e => { e.preventDefault(); snimi(); }}>
      <label>Naziv pošte<input className="unos" required maxLength={60} value={naziv} disabled={snima}
        onChange={e => setNaziv(e.target.value)} /></label>
      <button className="dugme" disabled={!poste || snima || !naziv.trim()}>Dodaj poštu</button>
    </form>
    {greska && <p className="greska" role="alert">{greska}</p>}
    <div className="lista-stavki">
      {poste?.map(p => <div key={p.id} className="nar-red">
        <b style={{overflowWrap:'anywhere'}}>{p.naziv}{!p.aktivna && ' · Skrivena'}</b>
        <button className="dugme obrub malo" disabled={snima} onClick={() => snimi(p)}>{p.aktivna ? 'Sakrij' : 'Prikaži'}</button>
      </div>)}
    </div>
  </section>;
}
