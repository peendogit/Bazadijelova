import { Ponuda } from './IzborPopravke.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../store.jsx';
import Stranice from '../../components/Stranice.jsx';
import Popravka, { Trosak } from './Popravka.jsx';
import './radionica.css';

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
  const [br,strana]=useState(1);
  const [podaci,set]=useState(null);
  const [red,uredi]=useState(null);
  const [upit,pitaj]=useState(null);
  const [radi,zauzmi]=useState(false);
  const [greska,g]=useState('');
  const [rev,osvjezi]=useState(0);
  const [filter,trazi]=useState('');
  const omiljeni=tab==='omiljeni';
  useEffect(()=>{
    const c=new AbortController();
    const ucitaj=path=>api(put+path,{signal:c.signal});
    set(null);
    g('');
    Promise.all([ucitaj('otpadi'),omiljeni?null:ucitaj('popravke?strana='+br)])
      .then(([otpadi,p])=>{if(!c.signal.aborted) set({otpadi,...p});})
      .catch(e=>{if(!c.signal.aborted) g(e.message);});
    return ()=>c.abort();
  },[br,rev,omiljeni]);

  function nazad() { uredi(null); pitaj(null); g(''); }
  async function izvrsi(path,metoda,tijelo,poruka) {
    zauzmi(true);
    g('');
    try {
      await api(path,{metoda,tijelo});
      nazad();
      if (poruka) obavijest(poruka);
      if (metoda==='DELETE' && podaci.lista.length===1 && br>1) strana(br-1);
      if (path===put+'popravke') strana(1);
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
    </> : red ? <Popravka red={red} radi={radi} nazad={nazad} sacuvaj={p=>red.id?
      izvrsi(put+'popravke/'+red.id,'PUT',{verzija:red.verzija,podaci:p},'Popravka sačuvana'):
      izvrsi(put+'popravke','POST',p,'Popravka sačuvana')}/>
    : upit ? <Upit red={upit} otpadi={otpadi} radi={radi} nazad={nazad}
      posalji={b=>izvrsi('/upiti','POST',b,'Poslano · Odgovor pratite u tabu Upiti')}/>
    : <>
      <button className="dugme" disabled={radi} onClick={()=>uredi({})}>+ Nova popravka</button>
      {!lista.length && <p>Dodajte vozilo i spisak dijelova za obračun troška i slanje upita.</p>}
      {lista.map(x=><article key={x.id} className="nalog-kartica">
        <strong>{x.podaci.vozilo}</strong>
        {x.podaci.oznaka && <small>Interno · {x.podaci.oznaka}</small>}
        <details><summary>Pronađi dijelove ({x.podaci.stavke.length})</summary>
          {x.podaci.stavke.map((s,i)=><div className="rad-ponuda" key={i}><span>{s.kom} × {s.naziv} · {s.cijena?s.cijena+' '+x.podaci.valuta+' / kom.':'Bez cijene'}</span><Ponuda vozilo={x.podaci.vozilo} naziv={s.naziv}/></div>)}
        </details>
        <Trosak p={x.podaci}/>
        <div className="rad-red">
          <button className="dugme" disabled={radi} onClick={()=>pitaj(x)}>Upit za dijelove</button>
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
