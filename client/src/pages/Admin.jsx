import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { lijeno } from '../lijeno.js';
import { Ucitavanje } from '../components/Zajednicko.jsx';
import { napraviAdminApi } from './adminApi.js';

const tabovi = [
  { id:'', naziv:'Pregled', Stranica:lijeno('AdminPregled', () => import('./admin/Pregled.jsx')) },
  { id:'upiti', naziv:'Upiti', Stranica:lijeno('AdminUpiti', () => import('./AdminUpiti.jsx')) },
  { id:'vozila', naziv:'Vozila', Stranica:lijeno('AdminVozila', () => import('./AdminVozila.jsx')) },
  { id:'tipovi', naziv:'Tipovi dijelova', Stranica:lijeno('JavniTipovi', () => import('./JavniTipovi.jsx')) },
  { id:'posta', naziv:'Brza pošta', Stranica:lijeno('AdminPosta', () => import('./admin/Posta.jsx')) },
  { id:'dnevnik', naziv:'Dnevnik', Stranica:lijeno('Dnevnik', () => import('./Dnevnik.jsx')) },
  { id:'uparivanje', naziv:'Uparivanje vozila', trebaOtpade:true, Stranica:lijeno('Uparivanje', () => import('./Uparivanje.jsx')) },
  { id:'potraznja', naziv:'Potražnja', Stranica:lijeno('AdminPotraznja', () => import('./admin/Potraznja.jsx')) },
  { id:'performanse', naziv:'Performanse', Stranica:lijeno('Performanse', () => import('./Nadzor.jsx').then(m => ({default:m.Performanse}))) },
  { id:'duplikati', naziv:'Duplikati', trebaOtpade:true, Stranica:lijeno('Duplikati', () => import('./Nadzor.jsx').then(m => ({default:m.Duplikati}))) },
  { id:'servisi', naziv:'Servisi', Stranica:lijeno('Servisi', () => import('./admin/Servisi.jsx')) },
];

function SaOtpadima({ api, Stranica }) {
  const [otpadi, setOtpadi] = useState(null);
  useEffect(() => {
    api('/admin/otpadi').then(setOtpadi).catch(() => setOtpadi([]));
  }, [api]);
  return otpadi ? <Stranica api={api} ucitaj={api} otpadi={otpadi} /> : <Ucitavanje />;
}

export default function Admin() {
  const [api] = useState(napraviAdminApi);
  const [trazi, setTrazi] = useState('');
  const [sp, postavi] = useSearchParams();
  const tab = sp.get('tab');
  const trazeni = ['tezine','poste'].includes(tab) ? 'posta' : tab;
  const { id, Stranica, trebaOtpade } = tabovi.find(t => t.id === trazeni) || tabovi[0];
  const marka = sp.get('marka') || '';
  const markaId = /^[1-9]\d*$/.test(marka) ? marka : '';
  function setMarkaId(marka, replace = false) {
    postavi(marka ? { tab:'vozila', marka } : { tab:'vozila' }, { replace });
  }
  function otvori(novi) {
    if (novi !== id) postavi(novi ? { tab:novi } : {});
  }
  return <>
    <h1>Administracija</h1>
    <div className="tabovi admin-tabovi">{tabovi.map(t => (
      <button key={t.id} className={id === t.id ? 'tab aktivan' : 'tab'} aria-pressed={id === t.id}
        onClick={() => otvori(t.id)}>{t.naziv}</button>
    ))}</div>
    <label className="admin-tab-izbor">
      <span className="sr-only">Odjeljak administracije</span>
      <select className="unos" value={id} onChange={e => otvori(e.target.value)}>
        {tabovi.map(t => <option key={t.id} value={t.id}>{t.naziv}</option>)}
      </select>
    </label>
    <Suspense fallback={<Ucitavanje />}>
      {trebaOtpade ? <SaOtpadima api={api} Stranica={Stranica} /> :
        <Stranica api={api} markaId={markaId} setMarkaId={setMarkaId} trazi={trazi} setTrazi={setTrazi} />}
    </Suspense>
  </>;
}
