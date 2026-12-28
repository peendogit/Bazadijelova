import { usePovratak } from '../povratak.js';
import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api, qs } from '../api.js';
import { useApp } from '../store.jsx';
import { DioKartica, Mrvice, Ucitavanje, Prazno } from '../components/Zajednicko.jsx';
import Pretraga, { polja } from '../components/Pretraga.jsx';

export function ListaDijelova({ fiksno = {}, nazivDonora }) {
  const [sp, setSp] = useSearchParams();
  const { valuta } = useApp();
  const { snimak, mreza, zapamti } = usePovratak();
  const [podaci, setPodaci] = useState(snimak?.podaci || null);
  const [greska, setGreska] = useState(false);
  const filteri = {
    ...Object.fromEntries([...polja,'godiste','sifra','internet_id','oem'].map(k => [k, sp.get(k) || ''])),
    sort: sp.get('sort') || 'novo', strana: sp.get('strana') || '1', ...fiksno,
  };
  const kljuc = qs(filteri);
  useEffect(() => {
    let aktivno = true;
    if (snimak?.kljuc === kljuc) {
      setPodaci(snimak.podaci);
      if (Date.now() - snimak.vrijeme < 120000) return;
    } else setPodaci(null);
    setGreska(false);
    const kontroler = new AbortController();
    api('/dijelovi' + kljuc, { signal: kontroler.signal }).then(r => { if (aktivno) setPodaci(r); })
      .catch(() => { if (aktivno) setGreska(true); });
    return () => { aktivno = false; kontroler.abort(); };
  }, [kljuc]);

  const postavi = (izmjene) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(izmjene)) v ? n.set(k, v) : n.delete(k);
    if (!('strana' in izmjene)) n.delete('strana');
    setSp(n);
  };
  return (
    <>
      {!fiksno.donor && <Pretraga key={valuta} />}
      <section id="rezultati-pretrage">
        <div className="traka">
          <span className="tiho" aria-live="polite">{podaci ? `${podaci.ukupno.toLocaleString('bs-BA')} ${podaci.ukupno % 10 === 1 && podaci.ukupno % 100 !== 11 ? 'rezultat' : 'rezultata'}` : ' '}</span>
          <select className="unos" style={{ width: 'auto' }} value={filteri.sort} onChange={(e) => postavi({ sort: e.target.value })}>
            <option value="novo">Najnovije</option>
            <option value="jeftino">Najniža cijena</option>
            <option value="skupo">Najviša cijena</option>
            <option value="km">Najmanje kilometara</option>
          </select>
        </div>
        {greska ? <p className="greska" role="alert">Pretraga trenutno nije dostupna. Pokušajte ponovo.</p> : !podaci ? <Ucitavanje /> : podaci.dijelovi.length === 0 ? (
          <div className="kartica"><Prazno>
            <p>Nema dijelova za ovu pretragu.</p>
            <p className="malo">Pokušajte bez nekog filtera ili pretražite po OEM broju.</p>
            <Link to={`/trazim${filteri.q ? `?dio=${encodeURIComponent(filteri.q)}` : ''}`} className="dugme" style={{ marginTop: 6 }}>Objavi da tražiš ovaj dio</Link>
          </Prazno></div>
        ) : (
          <>
            <div className="mreza-dijelova" ref={mreza} onClickCapture={zapamti({ podaci, kljuc })}>{podaci.dijelovi.map((d) => <DioKartica key={d.id} d={d} nazivDonora={nazivDonora} />)}</div>
            {podaci.strana_ukupno > 1 && (
              <div className="stranice">
                <button className="dugme obrub malo" disabled={podaci.strana <= 1} onClick={() => postavi({ strana: podaci.strana - 1 })}>← Nazad</button>
                <span className="tiho">{podaci.strana} / {podaci.strana_ukupno}</span>
                <button className="dugme obrub malo" disabled={podaci.strana >= podaci.strana_ukupno} onClick={() => postavi({ strana: podaci.strana + 1 })}>Dalje →</button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

export default function Dijelovi() {
  return (
    <>
      <div className="traka"><Mrvice stavke={[['Početna', '/'], ['Dijelovi']]} /></div>
      <ListaDijelova />
    </>
  );
}
