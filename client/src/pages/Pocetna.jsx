import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../api.js';
import { DioKartica } from '../components/Zajednicko.jsx';
import Pretraga from '../components/Pretraga.jsx';
import { InstalirajBaner } from '../components/Instaliraj.jsx';

export default function Pocetna() {
  const [novi, setNovi] = useState([]);
  const [stat, setStat] = useState(null);

  const [filteri, pretrazi] = useState({});
  const [greska, setGreska] = useState(false);
  const upit = qs(filteri);
  useEffect(() => {
    let aktivno = true;
    setGreska(false);
    setNovi(null);
    api('/dijelovi' + upit).then(r => { if (aktivno) setNovi(r.dijelovi.slice(0,8)); })
      .catch(() => { if (aktivno) setGreska(true); });
    return () => { aktivno = false; };
  }, [upit]);
  useEffect(() => {
    api('/statistika').then(setStat).catch(() => {});
  }, []);

  return (
    <>
      <InstalirajBaner />
      <Pretraga pocetna onPretraga={pretrazi} />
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
          <div className="mreza-dijelova">{novi.map((d) => <DioKartica key={d.id} d={d} />)}</div>
        </div>
      )}
    </>
  );
}
