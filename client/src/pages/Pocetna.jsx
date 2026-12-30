import KatalogMarki from '../components/KatalogMarki.jsx';
import { usePovratak } from '../povratak.js';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, qs } from '../api.js';
import { DioKartica } from '../components/Zajednicko.jsx';
import Pretraga from '../components/Pretraga.jsx';
import { InstalirajBaner } from '../components/Instaliraj.jsx';

// Brza pretraga nema filtere u URL-u.
const pretrage = new Map();

export default function Pocetna() {
  const { key } = useLocation();
  const { snimak, mreza, zapamti } = usePovratak();
  const [novi, setNovi] = useState(snimak?.novi || []);
  const [stat, setStat] = useState(snimak?.stat || null);

  const [filteri, postavi] = useState(pretrage.get(key) || snimak?.filteri || {});
  function pretrazi(p) {
    pretrage.set(key, p);
    if (pretrage.size > 300) pretrage.delete(pretrage.keys().next().value);
    postavi(p);
  }
  const [greska, setGreska] = useState(false);
  const upit = qs(filteri);
  useEffect(() => {
    let aktivno = true;
    setGreska(false);
    if (snimak?.upit !== upit) setNovi(null);
    else {
      setNovi(snimak.novi);
      if (Date.now() - snimak.vrijeme < 120000) return;
    }
    const kontroler = new AbortController();
    const ucitaj = () => api('/dijelovi' + (upit || '?pregled=1'), { signal: kontroler.signal });
    const rani = !upit && window.prvaPonuda;
    if (rani) delete window.prvaPonuda;
    const zahtjev = rani ? rani.then(r => r || ucitaj()) : ucitaj();
    zahtjev.then(r => { if (aktivno) setNovi(r.dijelovi.slice(0,8)); })
      .catch(() => { if (aktivno) setGreska(true); });
    return () => { aktivno = false; kontroler.abort(); };
  }, [upit]);
  useEffect(() => {
    api('/statistika').then(setStat).catch(() => {});
  }, []);

  return (
    <>
      <InstalirajBaner />
      <Pretraga pocetna pocetni={filteri} onPretraga={pretrazi} />
      {!upit && <KatalogMarki />}
      {stat && (
        <div className="statistika" style={{ padding: '0 6px' }}>
          <span><b>{stat.dijelova.toLocaleString('bs-BA')}</b> {stat.dijelova === 1 ? 'dio' : 'dijelova'} na stanju</span>
          {stat.otpada > 1 && <span><b>{stat.otpada}</b> otpada</span>}
        </div>
      )}
      {greska && <p role="alert">Pretraga trenutno nije dostupna.</p>}
      {upit && novi?.length === 0 && <p role="status">Nema dijelova za ovu pretragu.</p>}
      {novi?.length > 0 && (
        <div className="odjeljak">
          <div className="traka" style={{ padding: '0 4px' }}><h2 style={{ margin: 0 }}>{upit ? "Rezultati pretrage" : "Novo u ponudi"}</h2><Link to={"/dijelovi"+upit}>{upit ? "Svi rezultati" : "Svi dijelovi"} →</Link></div>
          <div className="mreza-dijelova" ref={mreza} onClickCapture={zapamti({ novi, stat, filteri, upit })}>{novi.map((d) => <DioKartica key={d.id} d={d} />)}</div>
        </div>
      )}
    </>
  );
}
