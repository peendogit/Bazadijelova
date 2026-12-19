import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { DioKartica } from '../components/Zajednicko.jsx';
import Pretraga from '../components/Pretraga.jsx';
import { InstalirajBaner } from '../components/Instaliraj.jsx';

export default function Pocetna() {
  const [novi, setNovi] = useState([]);
  const [stat, setStat] = useState(null);

  useEffect(() => {
    api('/dijelovi?sort=novo').then((r) => setNovi(r.dijelovi.slice(0, 8))).catch(() => {});
    api('/statistika').then(setStat).catch(() => {});
  }, []);

  return (
    <>
      <InstalirajBaner />
      <Pretraga pocetna />
      {stat && (
        <div className="statistika" style={{ padding: '0 6px' }}>
          <span><b>{stat.dijelova.toLocaleString('bs-BA')}</b> {stat.dijelova === 1 ? 'dio' : 'dijelova'} na stanju</span>
          {stat.otpada > 1 && <span><b>{stat.otpada}</b> otpada</span>}
        </div>
      )}
      {novi.length > 0 && (
        <div className="odjeljak">
          <div className="traka" style={{ padding: '0 4px' }}><h2 style={{ margin: 0 }}>Novo u ponudi</h2><Link to="/dijelovi">Svi dijelovi →</Link></div>
          <div className="mreza-dijelova">{novi.map((d) => <DioKartica key={d.id} d={d} />)}</div>
        </div>
      )}
    </>
  );
}
