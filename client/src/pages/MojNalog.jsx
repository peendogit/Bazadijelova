import { ProfilServisa, odobren } from '../components/Servis.jsx';
import Kontakt from '../components/Kontakt.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../store.jsx';
import { Mrvice, Ucitavanje } from '../components/Zajednicko.jsx';

const STATUSI = { nova: 'Nova', potvrdjena: 'Potvrđena', poslana: 'Poslana', zavrsena: 'Završena', otkazana: 'Otkazana', novi: 'Čeka odgovor', odgovoren: 'Odgovoreno', zatvoren: 'Zatvoreno' };

export default function MojNalog() {
  const { cijena, korisnik } = useApp();
  const [narudzbe, setNarudzbe] = useState(null);
  const [upiti, setUpiti] = useState([]);
  const [zahtjevi, setZahtjevi] = useState([]);
  function osvjezi() {
    api('/moje-narudzbe').then(setNarudzbe).catch(() => setNarudzbe([]));
    api('/moji-upiti').then(setUpiti).catch(() => {});
  }
  async function otkazi(n) {
    const razlog=prompt('Unesite razlog otkazivanja');
    if(!razlog?.trim()) return;
    try {await api('/moje-narudzbe/'+n.id+'/otkazi',{metoda:'PUT',tijelo:{otpad_id:n.otpad_id,razlog,prethodni:n.status}});}
    catch(e){alert(e.message);}
    osvjezi();
  }
  useEffect(() => {
    osvjezi();
    api('/moji-zahtjevi').then(setZahtjevi).catch(() => {});
    const t=setInterval(osvjezi,15000);
    return ()=>clearInterval(t);
  }, []);
  if (!narudzbe) return <Ucitavanje />;
  return (
    <>
      <div className="traka"><Mrvice stavke={[['Početna', '/'], ['Moj nalog']]} /></div>
      <div className="kartica kartica-tijelo">
        <h1>{korisnik.ime || korisnik.email}</h1>
        <ProfilServisa/>
        {korisnik.uloga==='otpad' && <Link className="dugme obrub malo" to="/panel/narudzbe">Primljene narudžbe</Link>}
        <h2 style={{ marginTop: 16 }}>{korisnik.uloga==='otpad' ? 'Moje kupovine' : 'Narudžbe'}</h2>
        {!narudzbe.length && <p className="tiho">Još nemate narudžbi.</p>}
        <div className="lista-stavki">
          {narudzbe.map((n) => (
            <div key={n.id}>
              <div className="traka" style={{ marginBottom: 4 }}>
                <b>#{n.id} · {n.otpad}</b>
                <span className={`status status-${n.status}`}>{STATUSI[n.status]}</span>
              </div>
              {(n.stavke || []).map((s) => <div key={s.id} className="malo">{s.dio_id ? <Link className="naruceni-dio" to={`/dio/${s.dio_id}`}>{s.naziv}</Link> : s.naziv} · {cijena(s.cijena_km)}</div>)}
              <div className="tiho malo">{new Date(n.kreiran).toLocaleDateString('bs-BA')} · ukupno {cijena(n.ukupno_km + n.dostava_km)}{n.dostava_po_dogovoru ? ' + dostava' : n.nacin==='licno' ? ' · lično preuzimanje' : ' · uključena dostava '+cijena(n.dostava_km)}</div>
              {n.naknadna_dostava!=null && <p>Poštarina (informativno) · {cijena(n.naknadna_dostava)}</p>}
              {n.posiljka && <p>Broj pošiljke · {n.posiljka}</p>}
              {n.razlog && <p>Razlog otkazivanja · {n.razlog}</p>}
              {odobren(korisnik) && ['nova','potvrdjena'].includes(n.status) && <button className="dugme obrub malo" onClick={()=>otkazi(n)}>Otkaži narudžbu</button>}
              <Kontakt telefon={n.otpad_telefon} grad={n.otpad_grad} />
              {['poslana', 'zavrsena'].includes(n.status) && n.token && (
                <Link to={`/ocjena/${n.token}`} className="malo">{n.ocjena ? `Vaša ocjena: ${'★'.repeat(n.ocjena)} (izmijeni)` : '★ Ocijenite otpad'}</Link>
              )}
            </div>
          ))}
        </div>
        <h2 style={{ marginTop: 22 }}>Tražim dio</h2>
        {!zahtjevi.length && <p className="tiho">Niste objavili nijedan zahtjev. <Link to="/trazim">Objavi šta tražiš</Link></p>}
        <div className="lista-stavki">
          {zahtjevi.map((z) => (
            <Link key={z.token} to={`/zahtjev/${z.token}`} className="traka" style={{ marginBottom: 0, color: 'inherit' }}>
              <b>{z.naziv}</b>
              <span className="tiho malo">{z.broj_ponuda} ponuda · {z.status === 'otvoren' ? 'otvoren' : 'zatvoren'}</span>
            </Link>
          ))}
        </div>
        <h2 style={{ marginTop: 22 }}>Upiti</h2>
        {!upiti.length && <p className="tiho">Još niste slali upite.</p>}
        <div className="lista-stavki">
          {upiti.map((u) => (
            <div key={u.id}>
              <div className="traka" style={{ marginBottom: 4 }}>
                <b>{u.otpad}{u.dio ? ` · ${u.dio}` : ''}</b>
                <span className={`status status-${u.status}`}>{STATUSI[u.status]}</span>
              </div>
              <div className="malo">{u.poruka}</div>
              {u.za_cijenu && <div className="info">
                {u.ponuda_km ? Date.parse(u.vrijedi_do)>Date.now() ? cijena(u.ponuda_km)+' · važi do '+new Date(u.vrijedi_do).toLocaleString('bs-BA') : 'Ponuda je istekla' : 'Čekamo cijenu'}
                {u.dio_id && <Link to={'/dio/'+u.dio_id}> · Otvori dio</Link>}
              </div>}
              {u.odgovor && <div className="info"><b>Odgovor:</b> {u.odgovor}</div>}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
