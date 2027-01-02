import {usePamtim,useKorak} from '../pamcenje.js';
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

const normalizuj = tekst => tekst.toLowerCase().replaceAll('đ','dj').normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const odgovara = (tekst, rijeci) => {
  if (!rijeci.length) return true;
  const naziv = normalizuj(tekst);
  return rijeci.every(r=>naziv.includes(r));
};
const pojmovi = unos => unos.split(/\s+/).map(normalizuj).filter(Boolean);

function KatalogVozila({ katalog, odaberi }) {
  const [unos, promijeni] = useState('');
  const [limit, povecaj] = useState(40);
  const rijeci = pojmovi(unos);
  const lista = rijeci.length ? katalog.filter(g=>odgovara(ime(g)+' '+g.model,rijeci)) : katalog;
  return <details className="upari-katalog">
    <summary>Izaberi iz kataloga vozila</summary>
    <input type="search" className="unos" aria-label="Pretraga kataloga vozila"
      placeholder="Marka, model ili generacija" value={unos}
      onChange={e=>{promijeni(e.target.value); povecaj(40);}}/>
    <div>
      {lista.slice(0,limit).map(g=><button key={g.id} type="button" onClick={e=>{
        const detalji = e.currentTarget.closest('details');
        odaberi(g);
        detalji.open=false;
        detalji.querySelector('summary').focus();
      }}>{ime(g)}</button>)}
      {!lista.length && <p>Nema rezultata. Pokušaj s kraćim nazivom.</p>}
      {lista.length>limit && <button type="button" onClick={()=>povecaj(limit+40)}>Prikaži još</button>}
    </div>
  </details>;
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
        <KatalogVozila katalog={katalog} odaberi={x=>{M(x.marka); N(x.model); G(x.id);}}/>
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
  const [korak,otvori,nazad] = useKorak('uparivanje.'+(otpad||'moj'));
  const izvor = korak ?? '';
  const [vozila,V] = useState(null);
  const [red,uredi] = useState(null);
  const [q,trazi] = usePamtim((otpad||'moj')+'.Uparivanje.q','');
  const [filter,F] = usePamtim((otpad||'moj')+'.Uparivanje.filter','Neupareno');
  const [filterVozila,postaviFilterVozila] = usePamtim((otpad||'moj')+'.Uparivanje.filterVozila','Sva vozila');
  const aktivniFilter = izvor ? filterVozila : filter;
  const [n,broj] = usePamtim((otpad||'moj')+'.Uparivanje.n',40);
  const [verzija,osvjezi] = useState(0);
  const [greska,E] = useState('');
  const [saljem,posalji] = useState('');
  const [problem,upozori] = useState(null);
  const url = '/moj-otpad/uparivanje';
  async function potvrdi(r) {
    if (saljem) return;
    posalji(r.kljuc); upozori(null);
    try {
      const odgovor = await api(url+qs({otpad}),{metoda:'POST',tijelo:{
        kljuc:r.kljuc, generacija:r.prijedlog[0], potvrdiPrijedlog:r.neupareno
      }});
      if (!odgovor.ok) throw new Error('Potvrda nije sačuvana. Osvježite pregled.');
      osvjezi(v=>v+1);
    } catch(e) {
      upozori({kljuc:r.kljuc,tekst:e.message});
      posalji('');
    }
  }
  useEffect(()=>{
    const c = new AbortController();
    if (!saljem) { set(null); V(null); }
    E('');
    const citaj = x=>api(url+qs({otpad,izvor:x}),{signal:c.signal});
    Promise.all([citaj(''),izvor ? citaj(izvor) : null]).then(([p,v])=>{
      if (!c.signal.aborted) {set(p); V(v); posalji('');}
    }).catch(e=>{if(!c.signal.aborted) E(e.message);});
    return ()=>c.abort();
  },[otpad,izvor,verzija]);
  function prikazi(x) { if(x)otvori(x);else nazad(); }
  if (greska) return <p className="greska">{greska}</p>;
  if (!podaci) return <Ucitavanje/>;
  const kat = new Map(podaci.katalog.map(g=>[g.id,g]));
  const nazivi = ids => ids.map(id=>ime(kat.get(id))).join(', ');
  const status = r => r.trenutno.length && r.trenutno.every(id => id != null) ? 'Upareno' : 'Neupareno';
  const mozePotvrditi = r => !izvor && r.kljuc.startsWith('m:') && !r.pravilo && r.neupareno > 0
    && r.prijedlog.length === 1 && kat.has(r.prijedlog[0])
    && r.trenutno.every(id=>id == null || id === r.prijedlog[0]);
  const rijeci = pojmovi(q);
  const lista = (vozila || podaci).stavke.filter(r=>
    (aktivniFilter === 'Sva vozila' || aktivniFilter === status(r)) &&
    (!rijeci.length || odgovara([izvor,r.kljuc,r.izvor_id,r.podaci?.naziv,r.podaci?.opis,
      nazivi(r.trenutno),nazivi(r.prijedlog)].join(' '),rijeci)));
  return <section className="kartica kartica-tijelo">
    {izvor && <button className="dugme obrub malo" onClick={()=>prikazi('')}>← Nazad na nazive</button>}
    <h2>{prikaz(izvor) || 'Uparivanje vozila'}</h2>
    <p>{izvor ? 'Odaberite vozilo za pojedinačnu ispravku.' : 'Potvrdom čuvate pravilo za cijelu grupu i buduće uvoze. Pojedinačne ispravke ostaju sačuvane.'}</p>
    <div className="upari-filter">
      <input type="search" aria-label="Pretraga uparivanja" className="unos" placeholder={izvor ? 'Šifra vozila ili model' : 'Naziv iz programa ili kataloga'} value={q} onChange={e=>trazi(e.target.value)}/>
      <select className="unos" aria-label="Status" value={aktivniFilter} onChange={e=>{(izvor ? postaviFilterVozila : F)(e.target.value); broj(40);}}>
        {izvor && <option>Sva vozila</option>}
        <option>Neupareno</option>
        <option>Upareno</option>
      </select>
    </div>
    <p className="tiho">Rezultata ({lista.length})</p>
    {izvor && !lista.length && <p>Nema vozila za ovaj izbor.{' '}
      <button className="dugme obrub malo" onClick={()=>{trazi(''); postaviFilterVozila('Sva vozila');}}>Prikaži sva vozila</button>
    </p>}
    {lista.slice(0,n).map(r=><div className="upari-red" key={r.kljuc}>
      <div><small>Iz programa</small><strong>{r.izvor_id || prikaz(r.kljuc)}</strong>
        {r.podaci && <div>{r.podaci.naziv} · {r.podaci.opis}</div>}
        <span>Dijelovi ({r.dijelova})</span></div>
      <div><small>U Bazi</small><strong>{nazivi(r.trenutno)}</strong>
        <span>{status(r)}{r.neupareno > 0 && ` (${r.neupareno} od ${r.dijelova})`}{r.pravilo && ' · ručno'}</span>
        {(r.pravilo || nazivi(r.trenutno)!==nazivi(r.prijedlog)) && <div>Automatski prijedlog · {nazivi(r.prijedlog)}</div>}</div>
      <div>
        {mozePotvrditi(r) && <button className="dugme malo" disabled={!!saljem} onClick={()=>potvrdi(r)}>
          {saljem===r.kljuc ? 'Čuvam…' : 'Potvrdi prijedlog'}
        </button>}
        {problem?.kljuc===r.kljuc && <span role="alert">{problem.tekst}</span>}
        {r.kljuc!=='bez' && <button disabled={!!saljem} className={mozePotvrditi(r) ? 'dugme obrub malo' : 'dugme malo'} onClick={()=>uredi(r)}>{izvor ? 'Ispravi vozilo' : 'Uredi pravilo'}</button>}
        {!izvor && r.vozila>0 && <button className="dugme obrub malo" disabled={!!saljem} onClick={()=>prikazi(r.kljuc)}>Vozila ({r.vozila})</button>}</div>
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
