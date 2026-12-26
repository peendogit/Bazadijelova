import { useEffect, useState } from 'react';
import { Modal, Ucitavanje } from '../components/Zajednicko.jsx';
import { normalno } from '../components/Izbor.jsx';

export default function JavniTipovi({ api }) {
  const [broj, prikazi] = useState(60);
  const [tipovi, postavi] = useState(null);
  const [filter, filtriraj] = useState('');
  const [forma, otvori] = useState(null);
  const [greska, prijavi] = useState('');
  const [radi, cekaj] = useState(false);
  async function ucitaj() {
    const lista = await api('/admin/javni-tipovi');
    postavi(lista.sort((a,b) => a.naziv.localeCompare(b.naziv, 'bs')));
  }
  useEffect(() => { ucitaj().catch(e => prijavi(e.message)); }, []);
  function zatvori() {
    otvori(null);
    prijavi('');
  }
  async function snimi(e) {
    e.preventDefault();
    cekaj(true);
    try {
      await api('/admin/javni-tipovi', { metoda: 'POST', tijelo: { id: forma.id, naziv: forma.naziv, spoji: forma.spoji, obrisi: forma.obrisi } });
      zatvori();
      await ucitaj();
    } catch (err) { prijavi(err.message); }
    finally { cekaj(false); }
  }
  // Dodavanje i uklanjanje jednog zamjenskog naziva odmah se snima, prozor ostaje otvoren.
  async function sinonim(promjena) {
    cekaj(true);
    prijavi('');
    try {
      await api('/admin/javni-tipovi', { metoda: 'POST', tijelo: { id: forma.id, ...promjena } });
      await ucitaj();
      if (promjena.dodaj != null) otvori(f => ({ ...f, novi: '' }));
    } catch (err) { prijavi(err.message); }
    finally { cekaj(false); }
  }
  const upozorenje = greska && <div role="alert" className="greska">{greska}</div>;
  if (!tipovi) return upozorenje || <Ucitavanje />;
  const lista = tipovi.filter(t => t.nazivi.some(n => normalno(n).includes(normalno(filter))));
  const spajanje = forma?.spoji != null;
  return (
    <section className="kartica kartica-tijelo">
      <div className="traka">
        <h2 style={{ margin: 0 }}>Tipovi dijelova ({tipovi.length})</h2>
        <button className="dugme malo" onClick={() => otvori({ naziv: '' })}>+ Novi tip</button>
      </div>
      <p className="tiho">Ovi nazivi se nude u pretrazi. Uvoz ne dodaje nove tipove. Težine za dostavu uređuju se zasebno.</p>
      <input type="search" className="unos" placeholder="Traži po nazivu ili sinonimu" value={filter} onChange={e => filtriraj(e.target.value)} />
      {!forma && upozorenje}
      {!lista.length && <p>Nema odgovarajućih tipova.</p>}
      {lista.slice(0, broj).map(t => (
        <div key={t.id} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '12px 0', borderBottom: '1px solid var(--linija)' }}>
          <div style={{ flex: '1 1 210px', overflowWrap: 'anywhere' }}>
            <b>{t.naziv}</b>
            {t.nazivi.length > 1 && <div className="tiho malo">{t.nazivi.filter(n => n !== t.naziv).join(', ')}</div>}
          </div>
          <button className="dugme malo obrub" onClick={() => otvori({ id: t.id, naziv: t.naziv })}>Uredi</button>
          <button className="dugme malo obrub" disabled={tipovi.length < 2} onClick={() => otvori({ id: t.id, naziv: t.naziv, spoji: '' })}>Spoji</button>
          <button className="dugme malo opasno" onClick={() => otvori({ id: t.id, naziv: t.naziv, obrisi: true })}>Ukloni</button>
        </div>
      ))}
      {lista.length > broj && <button className="dugme obrub" onClick={() => prikazi(broj + 60)}>Prikaži još ({lista.length - broj})</button>}
      {forma && <Modal naslov={spajanje ? 'Spoji tipove' : forma.obrisi ? 'Ukloni tip' : forma.id ? 'Uredi tip' : 'Novi tip'} onZatvori={zatvori}>
        <form onSubmit={snimi}>
          {spajanje ? <>
            <p>„{forma.naziv}“ postaje sinonim za odabrani tip. U pretrazi će se nuditi samo odabrani naziv.</p>
            <select className="unos" required value={forma.spoji} onChange={e => otvori({ ...forma, spoji: Number(e.target.value) })}>
              <option value="">Odaberi tip koji ostaje</option>
              {tipovi.filter(t => t.id !== forma.id).map(t => <option key={t.id} value={t.id}>{t.naziv}</option>)}
            </select>
          </> : forma.obrisi ? <p>Ukloniti „{forma.naziv}“ i njegove sinonime iz prijedloga? Svi artikli ostaju na sajtu.</p> :
            <label>Naziv tipa<input className="unos" required maxLength={120} value={forma.naziv} onChange={e => otvori({ ...forma, naziv: e.target.value })} /></label>}
          {forma.id && !spajanje && !forma.obrisi && (() => {
            const tip = tipovi.find(t => t.id === forma.id);
            const ostali = (tip?.nazivi || []).filter(n => n !== tip.naziv);
            return <div style={{ marginTop: 14 }}>
              <div className="tiho malo">Zamjenski nazivi (pretraga ih tretira kao isti dio)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0' }}>
                {ostali.map(n => <span key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: '1px solid var(--linija)', borderRadius: 6, padding: '2px 4px 2px 8px' }}>
                  {n}<button type="button" className="dugme malo obrub" aria-label={'Ukloni ' + n} disabled={radi} onClick={() => sinonim({ ukloni: n })}>×</button>
                </span>)}
                {!ostali.length && <span className="tiho malo">Nema.</span>}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input className="unos" maxLength={120} placeholder="Dodaj naziv, npr. Odbojnik" value={forma.novi || ''}
                  onChange={e => otvori({ ...forma, novi: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Enter' && forma.novi?.trim()) { e.preventDefault(); sinonim({ dodaj: forma.novi }); } }} />
                <button type="button" className="dugme malo obrub" disabled={radi || !forma.novi?.trim()} onClick={() => sinonim({ dodaj: forma.novi })}>Dodaj</button>
              </div>
            </div>;
          })()}
          {upozorenje}
          <button className="dugme puno" disabled={radi} style={{ marginTop: 14 }}>{spajanje ? 'Potvrdi spajanje' : forma.obrisi ? 'Potvrdi uklanjanje' : 'Snimi'}</button>
        </form>
      </Modal>}
    </section>
  );
}
