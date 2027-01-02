import {useKorak,usePamtim} from '../../pamcenje.js';
import { prikaziDatum } from '../../datum.mjs';
import { Ponuda } from './IzborPopravke.jsx';
import { useEffect, useState, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../store.jsx';
import Stranice from '../../components/Stranice.jsx';
import Popravka, { Trosak } from './Popravka.jsx';
import './radionica.css';

import { lijeno } from '../../lijeno.js';
import PonudaServisa from './PonudaServisa.jsx';

const Nabavka=lijeno('Nabavka',()=>import('./Nabavka.jsx'));
const put='/servis/radionica/';
const naziv=o=>[o.naziv,o.grad].filter(Boolean).join(' · ');

function Upit({red,otpadi,posalji,radi,nazad}) {
  const [izbor,izaberi]=useState(()=>red.podaci.stavke.map((_,i)=>i+1));
  const [id,postavi]=useState('');
  return <div className="nalog-kartica">
    <b>Upit za cijene i dostupnost · {red.podaci.vozilo}</b>
    <label>Primalac<select className="unos" value={id} onChange={e=>postavi(e.target.value)}>
      <option value="">Izaberite otpad</option>
      {otpadi.filter(o=>o.dostupan).map(o=><option key={o.id} value={o.id}>{o.omiljen?'★ ':''}{naziv(o)}</option>)}
    </select></label>
    {red.podaci.stavke.map((s,i)=><label key={i} className="rad-izbor">
      <input type="checkbox" checked={izbor.includes(i+1)} onChange={e=>izaberi(e.target.checked?
        [...izbor,i+1]:izbor.filter(x=>x!==i+1))}/> {s.kom} × {s.naziv}
    </label>)}
    <small>Otpad dobija opis vozila, označene dijelove i kontakt servisa. Interna oznaka i troškovi ostaju privatni.</small>
    <div className="rad-red">
      <button className="dugme" disabled={radi||!id||!izbor.length} onClick={()=>posalji({
        popravka:red.id,verzija:red.verzija,otpad_id:Number(id),izbor
      })}>Pošalji upit ({izbor.length})</button>
      <button disabled={radi} className="dugme obrub" onClick={nazad}>Odustani</button>
    </div>
  </div>;
}

export default function Radionica({tab}) {
  const {obavijest}=useApp();
  const [br,strana]=usePamtim('Radionica.br',1);
  const [podaci,set]=useState(null);
  const [korak,otvori,vrati]=useKorak('radionica');
  const {red,nabavka,karton,upit}=korak||{};
  const uredi=red=>otvori({red});
  const uporedi=nabavka=>otvori({nabavka});
  const pitaj=upit=>otvori({upit});
  const [prosireno,prosiri]=usePamtim('radionica.otvorene',{});
  const [pojam,filtriraj]=usePamtim('Radionica.pojam','');
  const [radi,zauzmi]=useState(false);
  const [greska,g]=useState('');
  const [rev,osvjezi]=useState(0);
  const [filter,trazi]=usePamtim('Radionica.filter','');
  const omiljeni=tab==='omiljeni';
  useEffect(()=>{
    const c=new AbortController();
    const ucitaj=path=>api(put+path,{signal:c.signal});
    set(null);
    g('');
    Promise.all([ucitaj('otpadi'),omiljeni?null:ucitaj((karton?'karton/'+karton:'popravke')+'?strana='+br+'&q='+encodeURIComponent(pojam))])
      .then(([otpadi,p])=>{if(!c.signal.aborted) set({otpadi,...p});})
      .catch(e=>{if(!c.signal.aborted) g(e.message);});
    return ()=>c.abort();
  },[br,rev,omiljeni,karton,pojam]);

  function nazad(){g('');vrati();}
  async function izvrsi(path,metoda,tijelo,poruka) {
    zauzmi(true);
    g('');
    try {
      const rezultat=await api(path,{metoda,tijelo});
      if(path!==put+'popravke')nazad();
      if (poruka) obavijest(poruka);
      if (metoda==='DELETE' && podaci.lista.length===1 && br>1) strana(br-1);
      if (path===put+'popravke') {
        otvori({nabavka:rezultat},true);
      }
      if (path!=='/upiti') osvjezi(x=>x+1);
    } catch(e) { g(e.message); }
    finally { zauzmi(false); }
  }

  if (!podaci) return greska ? <button className="dugme obrub" onClick={()=>osvjezi(x=>x+1)}>{greska} · Pokušaj ponovo</button> : <p>Učitavanje…</p>;
  const {otpadi,lista,jos}=podaci;
  return <section className="radionica nalog-lista">
    <h2>{omiljeni?'Omiljeni otpadi':'Popravke'}</h2>
    {omiljeni ? <>
      <input className="unos" type="search" placeholder="Naziv otpada ili grad" aria-label="Pretraži otpade"
        value={filter} onChange={e=>trazi(e.target.value)}/>
      {[true,false].map(omiljen=>{
        const grupa=otpadi.filter(o=>o.omiljen===omiljen && naziv(o).toLowerCase().includes(filter.trim().toLowerCase()));
        return <div key={String(omiljen)} className="nalog-lista">
          <b>{omiljen?'Omiljeni':'Ostali otpadi'} ({grupa.length})</b>
          {grupa.map(o=><div className="rad-red" key={o.id}>
            {o.dostupan?<Link to={'/otpad/'+o.slug}>{naziv(o)}</Link>:<span>{naziv(o)} · Nedostupan</span>}
            <button className="dugme malo obrub" disabled={radi}
              onClick={()=>izvrsi(put+'otpadi/'+o.id,'PUT',{omiljen:!omiljen})}>
              {omiljen?'★ Ukloni':'☆ Dodaj'}</button>
          </div>)}
        </div>;
      })}
    </> : nabavka ? <Suspense fallback={<p>Učitavanje ponuda…</p>}>
      <Nabavka red={nabavka} nazad={nazad} radi={radi} prenesi={p=>izvrsi(put+'popravke/'+nabavka.id,'PUT',
        {verzija:nabavka.verzija,podaci:p},'Cijene su prenesene u popravku')}/>
    </Suspense> : red ? <Popravka red={red} radi={radi} nazad={nazad} sacuvaj={p=>red.id?
      izvrsi(put+'popravke/'+red.id,'PUT',{verzija:red.verzija,podaci:p},'Popravka sačuvana'):
      izvrsi(put+'popravke','POST',{...p,karton:red.karton},'Popravka sačuvana')}/>
    : upit ? <Upit red={upit} otpadi={otpadi} radi={radi} nazad={nazad}
      posalji={b=>izvrsi('/upiti','POST',b,'Poslano · Odgovor pratite u tabu Upiti')}/>
    : <>
      {karton ? <>
        <button className="dugme obrub" onClick={vrati}>← Sve popravke</button>
        <b>Karton vozila · istorija popravki</b>
        {!!lista.length && <button className="dugme" onClick={()=>{
          const {vozilo,oznaka,marza}=lista[0].podaci;
          uredi({karton,podaci:{vozilo,oznaka,marza}});
        }}>+ Nova popravka za ovo vozilo</button>}
      </> : <>
        <button className="dugme" disabled={radi} onClick={()=>uredi({})}>+ Nova popravka</button>
        <form className="rad-red" onSubmit={e=>{e.preventDefault();strana(1);filtriraj(e.target.elements.pojam.value.trim());}}>
          <input className="unos" type="search" name="pojam" aria-label="Vozilo ili interna oznaka" maxLength={100}
            placeholder="Vozilo ili interna oznaka" defaultValue={pojam} style={{flex:1}}/>
          <button className="dugme obrub">Traži</button>
          {pojam && <button type="button" className="dugme obrub" onClick={()=>{strana(1);filtriraj('');}}>Sve</button>}
        </form>
      </>}
      {!lista.length && <p>Dodajte vozilo i spisak dijelova za obračun troška i slanje upita.</p>}
      {lista.map(x=><article data-povratak={x.id} key={x.id} className="nalog-kartica">
        <strong>{x.podaci.vozilo}</strong>
        <small>#{x.id} {x.kreirana && ' · '+prikaziDatum(x.kreirana)} {x.podaci.km && ' · '+x.podaci.km+' km'}</small>
        {x.podaci.oznaka && <small>Interno · {x.podaci.oznaka}</small>}
        <details open={!!prosireno[x.id]} onToggle={e=>{
          const otvoreno=e.currentTarget.open;
          prosiri(staro=>!!staro[x.id]===otvoreno?staro:{...staro,[x.id]:otvoreno});
        }}><summary>Pronađi dijelove ({x.podaci.stavke.length})</summary>
          {x.podaci.stavke.map((s,i)=><div className="rad-ponuda" key={i}><span>{s.kom} × {s.naziv} · {s.cijena?s.cijena+' '+x.podaci.valuta+' / kom.':'Bez cijene'}</span><Ponuda vozilo={x.podaci.vozilo} naziv={s.naziv}/></div>)}
        </details>
        <Trosak p={x.podaci}/>
        <Link className="dugme obrub" to="/moj-nalog?tab=nabavka" state={{popravka:x}}>Pametna nabavka</Link>
        <PonudaServisa key={x.verzija} red={x}/>
        <div className="rad-red">
          <button className="dugme" disabled={radi} onClick={()=>uporedi(x)}>Uporedi ponude</button>
          {!karton && <button className="dugme obrub" onClick={()=>otvori({karton:x.karton||x.id})}>Karton vozila</button>}
        </div>
        <div className="rad-red">
          <button className="dugme obrub" disabled={radi} onClick={()=>pitaj(x)}>Upit jednom otpadu</button>
          <button className="dugme obrub" disabled={radi} onClick={()=>uredi(x)}>Uredi</button>
          <button className="dugme obrub" disabled={radi} onClick={()=>{
            if(confirm('Obrisati popravku za '+x.podaci.vozilo+'?')) izvrsi(put+'popravke/'+x.id,'DELETE',{verzija:x.verzija});
          }}>Obriši</button>
        </div>
      </article>)}
      <Stranice broj={br} jos={jos} idi={strana} naziv="Popravke"/>
    </>}
    {greska && <div role="alert" className="greska">{greska}</div>}
  </section>;
}
