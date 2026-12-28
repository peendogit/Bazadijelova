import { prikaziDatum } from '../datum.mjs';
import { useEffect, useState } from 'react';
import { api as osnovniApi, qs } from '../api.js';
import { Modal, Ucitavanje } from '../components/Zajednicko.jsx';

const prikaz = s => s==='bez' ? 'Bez naziva' : s.replace(/^m:/,'');
const ime = g => g ? [g.marka,g.naziv,g.od_god && '(' + g.od_god + '–' + (g.do_god || '') + ')'].filter(Boolean).join(' ') : 'Neprepoznato';
const jedinstveni = lista => [...new Set(lista.filter(Boolean))];

function Izbor({ naslov, vrijednost, promijeni, stavke }) {
  return <label>{naslov}
    <select className="unos" value={vrijednost} onChange={e=>promijeni(e.target.value)}>
      <option value="">Izaberite</option>
      {stavke.map(x=><option key={x}>{x}</option>)}
    </select>
  </label>;
}

function Ispravka({ red, katalog, zatvori, posalji, gotovo }) {
  const g = katalog.find(x=>x.id===(red.pravilo || red.prijedlog[0]));
  const [marka,M] = useState(g?.marka || '');
  const [model,N] = useState(g?.model || '');
  const [gen,G] = useState(g?.id || '');
  const [pregled,P] = useState(null);
  const [greska,E] = useState('');
  const [radi,R] = useState(false);
  const lista = katalog.filter(x=>x.marka===marka);
  async function primijeni(generacija) {
    R(true); E('');
    try {
      const rez = await posalji({ kljuc:red.kljuc,generacija,potvrda:pregled?.potvrda });
      if (rez.ok) gotovo();
      else P({...rez,generacija});
    } catch(e) { E(e.message); P(null); }
    finally { R(false); }
  }
  return <Modal naslov={red.izvor_id ? 'Samo ovo vozilo' : 'Pravilo za izvorni naziv'} onZatvori={zatvori}>
    <div className="upari-forma">
      <b>{red.izvor_id || prikaz(red.kljuc)}</b>
      {pregled ? <>
        <div className="info">{pregled.prije} → {pregled.poslije}</div>
        <strong>Vozila ({pregled.vozila}) · Dijelovi ({pregled.dijelova})</strong>
        <div>{red.izvor_id ? 'Izmjena važi za sve dijelove ovog vozila.' : 'Pravilo važi i za buduće uvoze. Pojedinačni izuzeci su izostavljeni.'}</div>
        {!pregled.generacija && <p>Primijeniće se preostala pravila ili automatsko prepoznavanje.</p>}
        <button disabled={radi} className="dugme" onClick={()=>primijeni(pregled.generacija)}>Potvrdi izmjenu</button>
        <button disabled={radi} className="dugme obrub" onClick={()=>P(null)}>Nazad</button>
      </> : <>
        <Izbor naslov="Marka" vrijednost={marka} promijeni={x=>{M(x);N('');G('');}} stavke={jedinstveni(katalog.map(x=>x.marka))}/>
        <Izbor naslov="Model" vrijednost={model} promijeni={x=>{N(x);G('');}} stavke={jedinstveni(lista.map(x=>x.model))}/>
        <label>Generacija<select className="unos" value={gen} onChange={e=>G(Number(e.target.value))}>
          <option value="">Izaberite</option>
          {lista.filter(x=>x.model===model).map(x=><option key={x.id} value={x.id}>{ime(x)}</option>)}
        </select></label>
        <button disabled={!gen || radi || red.pravilo===gen} className="dugme" onClick={()=>primijeni(gen)}>Pregled prije primjene</button>
        {red.pravilo && <button disabled={radi} className="dugme obrub" onClick={()=>primijeni(null)}>Ukloni ručno pravilo</button>}
      </>}
      {greska && <div role="alert" className="greska">{greska}</div>}
    </div>
  </Modal>;
}

function Pravila({ otpad, api }) {
  const [podaci,set] = useState(null);
  const [izvor,otvori] = useState('');
  const [vozila,V] = useState(null);
  const [red,uredi] = useState(null);
  const [q,trazi] = useState('');
  const [filter,F] = useState('');
  const [n,broj] = useState(40);
  const [verzija,osvjezi] = useState(0);
  const [greska,E] = useState('');
  const url = '/moj-otpad/uparivanje';
  useEffect(()=>{
    const c = new AbortController();
    set(null); V(null); E('');
    const citaj = x=>api(url+qs({otpad,izvor:x}),{signal:c.signal});
    Promise.all([citaj(''),izvor ? citaj(izvor) : null]).then(([p,v])=>{
      if (!c.signal.aborted) {set(p); V(v);}
    }).catch(e=>{if(!c.signal.aborted) E(e.message);});
    return ()=>c.abort();
  },[otpad,izvor,verzija]);
  function prikazi(x) { otvori(x); trazi(''); F(''); broj(40); }
  if (greska) return <p className="greska">{greska}</p>;
  if (!podaci) return <Ucitavanje/>;
  const kat = new Map(podaci.katalog.map(g=>[g.id,g]));
  const nazivi = ids => ids.map(id=>ime(kat.get(id))).join(', ');
  const status = r => r.pravilo ? 'Ručno' : r.nivo===2 ? 'Upareno' : r.nivo===1 ? 'Provjeriti' : 'Neprepoznato';
  const lista = (vozila || podaci).stavke.filter(r=>
    (!filter || filter===status(r) || (filter==='Za pregled' && !r.pravilo && r.nivo<2)) &&
    [r.kljuc,r.izvor_id,r.podaci?.naziv,r.podaci?.opis,nazivi(r.trenutno)].join(' ').toLowerCase().includes(q.toLowerCase()));
  return <section className="kartica kartica-tijelo">
    {izvor && <button className="dugme obrub malo" onClick={()=>prikazi('')}>← Svi nazivi</button>}
    <h2>{prikaz(izvor) || 'Uparivanje vozila'}</h2>
    <p>{izvor ? 'Odaberite vozilo za pojedinačnu ispravku.' : 'Visoka sigurnost prolazi automatski. Pregledajte ostale nazive i odaberite odgovarajuću generaciju.'}</p>
    <div className="upari-filter">
      <input type="search" aria-label="Pretraga uparivanja" className="unos" placeholder={izvor ? 'Šifra vozila ili model' : 'Naziv iz programa ili kataloga'} value={q} onChange={e=>trazi(e.target.value)}/>
      <select className="unos" aria-label="Status" value={filter} onChange={e=>F(e.target.value)}>
        <option value="">Svi statusi</option>
        {['Za pregled','Neprepoznato','Provjeriti','Upareno','Ručno'].map(s=><option key={s}>{s}</option>)}
      </select>
    </div>
    <p className="tiho">Rezultata ({lista.length})</p>
    {lista.slice(0,n).map(r=><div className="upari-red" key={r.kljuc}>
      <div><small>Iz programa</small><strong>{r.izvor_id || prikaz(r.kljuc)}</strong>
        {r.podaci && <div>{r.podaci.naziv} · {r.podaci.opis}</div>}
        <span>Dijelovi ({r.dijelova})</span></div>
      <div><small>U Bazi</small><strong>{nazivi(r.trenutno)}</strong>
        <span>{status(r)} · {['niska','srednja','visoka'][r.nivo]} sigurnost</span>
        {(r.pravilo || nazivi(r.trenutno)!==nazivi(r.prijedlog)) && <div>Automatski prijedlog · {nazivi(r.prijedlog)}</div>}</div>
      <div>{r.kljuc!=='bez' && <button className="dugme malo" onClick={()=>uredi(r)}>{izvor ? 'Ispravi vozilo' : 'Uredi pravilo'}</button>}
        {!izvor && r.vozila>0 && <button className="dugme obrub malo" onClick={()=>prikazi(r.kljuc)}>Vozila ({r.vozila})</button>}</div>
    </div>)}
    {n<lista.length && <button className="dugme obrub" onClick={()=>broj(n+40)}>Prikaži još</button>}
    <details><summary>Posljednje izmjene</summary>
      {podaci.istorija.map((h,i)=><p key={i}>{prikaziDatum(h.vrijeme, 'sekunde')} · {h.ime || h.uloga || 'Obrisan nalog'} · {prikaz(h.kljuc)}<br/>{h.prije} → {h.poslije} · Dijelovi ({h.dijelova})</p>)}
    </details>
    {red && <Ispravka red={red} katalog={podaci.katalog} zatvori={()=>uredi(null)}
      posalji={tijelo=>api(url+qs({otpad}),{metoda:'POST',tijelo})}
      gotovo={()=>{uredi(null);osvjezi(v=>v+1);}}/>}
  </section>;
}

export default function Uparivanje({ otpadi, api = osnovniApi }) {
  const [id,izaberi] = useState('');
  return <>
    {otpadi && <label>Otpad<select className="unos" value={id} onChange={e=>izaberi(e.target.value)}>
      <option value="">Izaberite otpad</option>
      {otpadi.map(o=><option key={o.id} value={o.id}>{o.naziv} · {o.grad}</option>)}
    </select></label>}
    {(!otpadi || id) && <Pravila api={api} key={id} otpad={id}/>}
  </>;
}
