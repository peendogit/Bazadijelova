import Potpis from '../components/Potpis.jsx';
import NovePonude from './panel/NovePonude.jsx';
import { useStranica } from '../useStranica.js';
import Stranice from '../components/Stranice.jsx';
import { prikaziDatum } from '../datum.mjs';
import { ProfilServisa, odobren } from '../components/Servis.jsx';
import { MeniKontakt, pitanjeZaDijelove } from '../components/Kontakt.jsx';
import { Suspense, useState, useRef } from 'react';
import { Auto, Zastavica, Korpa, Kamion, Zatvori, Poruka, Lupa, Postavke } from '../components/Ikone.jsx';
import { Link, useSearchParams } from 'react-router-dom';
import { api, SRBIJA } from '../api.js';
import { useApp } from '../store.jsx';
import { Mrvice, Ucitavanje } from '../components/Zajednicko.jsx';

import { lijeno } from '../lijeno.js';

const Pametna = lijeno('Pametna', () => import('./panel/Pametna.jsx'));
const Radionica = lijeno('Radionica', () => import('./panel/Radionica.jsx'));
const STATUSI = { nova: 'Nova', potvrdjena: 'Potvrđena', poslana: 'Poslana', zavrsena: 'Završena', otkazana: 'Otkazana', novi: 'Čeka odgovor', odgovoren: 'Odgovoreno', zatvoren: 'Zatvoreno' };

function Lista({ putanja, parametar, prazno, children }) {
  const [params, promijeni] = useSearchParams();
  const broj = Math.max(1, parseInt(params.get(parametar), 10) || 1);
  const {lista, jos, greska, ucitaj:osvjezi} = useStranica(putanja, broj);
  const vrh = useRef(null);
  function idi(na) {
    const novi = new URLSearchParams(params);
    novi.set(parametar, na);
    promijeni(novi, {preventScrollReset: true});
    vrh.current.scrollIntoView({block:'start'});
  }
  const spremno = !!lista;
  return <div className="nalog-lista" ref={vrh}>
    {greska && <button className="dugme obrub malo" onClick={osvjezi}>Učitavanje nije uspjelo · Pokušaj ponovo</button>}
    {!spremno && !greska && <Ucitavanje />}
    {spremno && <>
      {lista.length ? lista.map(x => children(x, osvjezi)) : <p className="tiho">{broj > 1 ? 'Nema više stavki.' : prazno}</p>}
      <Stranice broj={broj} jos={jos} idi={idi} naziv={parametar} />
    </>}
  </div>;
}

function Kanali({ zapis: n, narudzba=false }) {
  const o = {telefon:n.otpad_telefon, grad:n.otpad_grad, viber:n.otpad_viber, whatsapp:n.otpad_whatsapp};
  if (!o.telefon && !o.viber && !o.whatsapp) return null;
  const ids = (narudzba ? (n.stavke || []).map(s=>s.dio_id) : [n.dio_id]).filter(Boolean);
  const poruka = ids.length ? pitanjeZaDijelove(ids)
    : 'Pozdrav, imam pitanje za ' + (narudzba ? 'narudžbu' : 'upit') + ' #' + n.id + '.';
  return <MeniKontakt samoIkona o={o} poruka={poruka}/>;
}

function Kurir({ naziv }) {
  if (!naziv) return null;
  const ime = naziv.toLowerCase().replace(/[^a-z]/g, '');
  const url = /^xexpres{1,2}(bih|ba)?$/.test(ime)
    ? 'https://x-express.ba/korisnicki-panel/pracenje-posiljke'
    : /^euroexpres{1,2}(bih|ba)?$/.test(ime)
      ? 'https://www.euroexpress.ba/pracenje-posiljke' : null;
  return <div className="malo">
    Kurir · {url ? <a href={url} target="_blank" rel="noreferrer"><b>{naziv}</b> · Prati pošiljku ↗</a> : naziv}
  </div>;
}

function Status({ status }) {
  const Ikona = { nova: Korpa, poslana: Kamion, otkazana: Zatvori }[status];
  return <span className={`status status-${status}`}>
    {Ikona ? <Ikona /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/></svg>}
    {STATUSI[status]}
  </span>;
}

const osnovni = [
  ['narudzbe', 'Narudžbe', Korpa],
  ['upiti', 'Upiti', Poruka],
  ['trazim', 'Tražim dio', Lupa],
  ['nalog', 'Moj nalog', Postavke],
];

export default function MojNalog({ panel = false }) {
  const { cijena, korisnik, valuta, setValuta, obavijest } = useApp();
  const [params, promijeni] = useSearchParams();
  const servis = !panel && korisnik.uloga === 'kupac';
  const radionica = servis && odobren(korisnik);
  const tabovi = radionica ? [...osnovni.slice(0,2), ['popravke','Popravke',Auto], ['nabavka','Nabavka',Korpa],
    ['omiljeni','Omiljeni',Zastavica], ...osnovni.slice(2)] : osnovni;
  const tab = tabovi.find(([id]) => id === params.get('tab'))?.[0]
    ?? (odobren(korisnik) ? 'narudzbe' : 'nalog');
  const arhiva = params.has('ranije');
  async function otkazi(n, osvjezi) {
    const razlog=prompt('Unesite razlog otkazivanja');
    if(!razlog?.trim()) return;
    try {await api('/moje-narudzbe/'+n.id+'/otkazi',{metoda:'PUT',tijelo:{otpad_id:n.otpad_id,razlog,prethodni:n.status}});}
    catch(e){alert(e.message);}
    osvjezi();
  }
  async function kopirajBroj(broj) {
    try {
      await navigator.clipboard.writeText(broj);
      obavijest('Broj pošiljke kopiran');
    } catch {
      obavijest('Označite broj pošiljke i kopirajte ga ručno.');
    }
  }
  const narudzba = (n, osvjezi) => (
    <div className="nalog-kartica" key={n.id}>
      <div className="nar-red" style={{ marginBottom: 4 }}>
        <b>#{n.id} · {n.otpad}</b>
        <Status status={n.status} />
        <Kanali zapis={n} narudzba />
      </div>
      {(n.stavke || []).map((s) => <div key={s.id} className="malo">{s.dio_id ? <Link className="naruceni-dio" to={`/dio/${s.dio_id}`}>{s.naziv}</Link> : s.naziv} · {cijena(s.cijena_km)}</div>)}
      <div className="nar-red">
        <span className="tiho malo">{prikaziDatum(n.kreiran)}</span>
        <strong className="nar-cijena">{cijena(Number(n.ukupno_km) + Number(n.dostava_km || 0))}</strong>
      </div>
      <div className="tiho malo nalog-postarina">
        {n.nacin === 'licno' ? 'Lično preuzimanje'
          : n.naknadna_dostava != null ? 'Poštarina · ' + cijena(n.naknadna_dostava)
          : n.dostava_po_dogovoru ? 'Poštarina po dogovoru'
          : 'Uključena poštarina · ' + cijena(n.dostava_km)}
      </div>
      {n.nacin !== 'licno' && <Kurir naziv={n.kurir} />}
      {n.posiljka && <p style={{display: 'flex', alignItems: 'center'}}>
        <span>Broj pošiljke · <b>{n.posiljka}</b></span>
        <button type="button" className="nar-kopiraj" style={{flexShrink: 0}}
          title="Kopiraj broj pošiljke" aria-label="Kopiraj broj pošiljke" onClick={() => kopirajBroj(n.posiljka)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="8" y="8" width="13" height="13" rx="2" />
            <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1" />
          </svg>
        </button>
      </p>}
      {n.razlog && <p>Razlog otkazivanja · {n.razlog}</p>}
      {odobren(korisnik) && ['nova','potvrdjena'].includes(n.status) && <button className="dugme obrub malo" onClick={()=>otkazi(n, osvjezi)}>Otkaži narudžbu</button>}
      {['poslana', 'zavrsena'].includes(n.status) && n.token && (
        <Link to={`/ocjena/${n.token}`} className="malo">{n.ocjena ? `Vaša ocjena: ${'★'.repeat(n.ocjena)} (izmijeni)` : '★ Ocijenite otpad'}</Link>
      )}
    </div>
  );
  return (
    <>
      {!panel && <div className="traka"><Mrvice stavke={[['Početna', '/'], ['Moj nalog']]} /></div>}
      <div className="kartica kartica-tijelo moj-nalog">
        {!panel && <h1>{korisnik.ime || korisnik.email}</h1>}
        {servis && <nav className={radionica ? 'servis-tabovi prosireni' : 'servis-tabovi'} aria-label="Panel servisa">
          {tabovi.map(([id, naziv, Ikona]) => {
            const novi = new URLSearchParams(params);
            if(id!==tab)for(const p of ['zahtjev','razgovor','prije'])novi.delete(p);
            novi.set('tab', id);
            return <Link key={id} to={'?' + novi} aria-current={tab === id ? 'page' : undefined}>
              <Ikona />{naziv}{id==='nabavka'&&tab!==id&&<NovePonude/>}
            </Link>;
          })}
        </nav>}
        {radionica && tab==='nabavka' && <Suspense fallback={<Ucitavanje />}><Pametna key={korisnik.id} /></Suspense>}
        {radionica && ['popravke','omiljeni'].includes(tab) &&
          <Suspense fallback={<Ucitavanje />}><Radionica key={korisnik.id+tab} tab={tab} /></Suspense>}
        {servis && tab === 'nalog' && <>
          <h2>Podešavanja</h2>
          <ProfilServisa />
          {odobren(korisnik) && <div className="nalog-kartica">
            <b>{korisnik.servis.ime || korisnik.ime}</b>
            <span>{korisnik.servis.telefon || korisnik.telefon}</span>
            <span>{[korisnik.servis.adresa, korisnik.servis.postanski_broj, korisnik.servis.grad].filter(Boolean).join(' ')}</span>
          </div>}
          <label className="red-info">Valuta za prikaz cijena
            <select className="unos" style={{width:'auto'}} value={valuta} onChange={e => setValuta(e.target.value)}>
              { (SRBIJA ? ['RSD', 'EUR'] : ['KM', 'EUR']).map(v => <option key={v}>{v}</option>) }
            </select>
          </label>
        </>}
        {(!servis || tab === 'narudzbe') && <>
          <h2 style={{ marginTop: 16 }}>{korisnik.uloga==='otpad' ? 'Moje kupovine' : 'Narudžbe'}</h2>
          <Lista putanja="/moje-narudzbe?period=novo" parametar="narudzbe" prazno="Nema narudžbi u posljednjih 7 dana.">{narudzba}</Lista>
          <button className="nalog-arhiva" aria-expanded={arhiva} onClick={() => {
            const novi = new URLSearchParams(params);
            if (arhiva) novi.delete('ranije');
            else novi.set('ranije', '1');
            promijeni(novi, {preventScrollReset:true});
          }}>Narudžbe starije od 7 dana <span aria-hidden="true">{arhiva ? '−' : '+'}</span></button>
          {arhiva && <Lista putanja="/moje-narudzbe?period=ranije" parametar="ranije" prazno="Nema starijih narudžbi.">{narudzba}</Lista>}
        </>}
        {(!servis || tab === 'upiti') && <>
          <h2>Upiti</h2>
          <Lista putanja="/moji-upiti" parametar="upiti" prazno="Još niste slali upite.">
            {u => (
              <div className="nalog-kartica" key={u.id}>
                <div className="nar-red" style={{ marginBottom: 4 }}>
                  <b>{u.otpad}{u.dio ? ` · ${u.dio}` : ''}</b>
                  <span className={`status status-${u.status}`}>{STATUSI[u.status]}</span>
                  <Kanali zapis={u} />
                </div>
                <div className="malo" style={{whiteSpace:'pre-line'}}>{u.poruka}</div>
                {u.za_cijenu && <div className="info">
                  {u.ponuda_km ? Date.parse(u.vrijedi_do)>Date.now() ? <><b className="dobijena-cijena">{cijena(u.ponuda_km)}</b> · važi do {prikaziDatum(u.vrijedi_do, 'sekunde')}</> : 'Ponuda je istekla' : 'Čekamo cijenu'}
                  {u.dio_id && <Link to={'/dio/'+u.dio_id}> · Otvori dio</Link>}
                </div>}
                <Potpis osoba={u.potpis} telefon={u.otpad_telefon}/>
                {u.odgovor && <div className="info"><b>Odgovor:</b> {u.odgovor}</div>}
              </div>
            )}
          </Lista>
        </>}
        {(!servis || tab === 'trazim') && <>
          <h2>Tražim dio</h2>
          <Lista putanja="/moji-zahtjevi" parametar="zahtjevi" prazno={<>Niste objavili nijedan zahtjev. <Link to="/trazim">Objavi šta tražiš</Link></>}>
            {z => (
              <Link key={z.token} to={`/zahtjev/${z.token}`} className="traka" style={{ marginBottom: 0, color: 'inherit' }}>
                <b>{z.naziv}</b>
                <span className="tiho malo">{z.broj_ponuda} ponuda · {z.status === 'otvoren' ? 'otvoren' : 'zatvoren'}</span>
              </Link>
            )}
          </Lista>
        </>}
      </div>
    </>
  );
}
