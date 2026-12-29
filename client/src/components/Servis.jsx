import Mjesto from "./Mjesto.jsx";
import { prikaziDatum } from '../datum.mjs';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../store.jsx';

export const odobren = k => ['kupac','otpad'].includes(k?.uloga) && k.provjera==='odobren';

export function ProfilServisa() {
  const {korisnik:k,prijava}=useApp();
  const [greska,E]=useState('');
  if(k.uloga!=='kupac') return null;
  if(odobren(k)) return <p className="uspjeh">{k.servis.naziv} · Odobren servis</p>;
  if(k.provjera==='ceka') return <p className="info">Servis čeka provjeru administratora. <button className="dugme malo" onClick={()=>location.reload()}>Provjeri status</button></p>;
  async function snimi(e){
    e.preventDefault();
    try { prijava(await api('/auth/servis',{metoda:'PUT',tijelo:Object.fromEntries(new FormData(e.target))})); }
    catch(err){E(err.message);}
  }
  return <details className="info"><summary>{k.provjera==='odbijen'?'Servis nije odobren · Dopuni podatke':'Prijavi servis za provjeru'}</summary>
    <form className="b2b-polja" onSubmit={snimi}>
      {Object.entries({naziv:'Naziv servisa',jib:'JIB / PIB',ime:'Kontakt osoba',telefon:'Telefon',adresa:'Ulica i broj'}).map(([name,label])=>
        <label key={name}>{label}<input className="unos" required name={name} defaultValue={k.servis?.[name]||k[name]||''}/></label>)}
      <Mjesto pocetno={k.servis || {}} />
      <button className="dugme">Pošalji na provjeru</button>
      {greska && <p role="alert">{greska}</p>}
    </form></details>;
}

export function useCijene(ids) {
  const {korisnik}=useApp();
  const [rez,R]=useState(null);
  const [krug,K]=useState(0);
  const kljuc=odobren(korisnik)&&ids.length ? korisnik.id+':'+ids.join(',') : '';
  useEffect(()=>{
    if(!kljuc) return;
    const c=new AbortController();
    let timer, radi=false;
    async function provjeri(){
      if(radi || c.signal.aborted) return;
      radi=true;
      try {
        const rows=await api('/servis/cijene',{metoda:'POST',tijelo:{stavke:ids},signal:c.signal});
        if(!c.signal.aborted) R({kljuc,stavke:Object.fromEntries(rows.map(x=>[x.id,x]))});
      } catch(e){if(!c.signal.aborted) R({kljuc,greska:e.message});}
      finally {
        radi=false;
        if(!c.signal.aborted){clearTimeout(timer);timer=setTimeout(provjeri,15000);}
      }
    }
    provjeri();
    window.addEventListener('focus',provjeri);
    return ()=>{c.abort();clearTimeout(timer);window.removeEventListener('focus',provjeri);};
  },[kljuc,krug]);
  return [rez?.kljuc===kljuc?rez:null,()=>K(x=>x+1)];
}

export function CijenaServisa({id,rez,osvjezi}) {
  const {cijena}=useApp();
  const [radi,R]=useState(false);
  if(!rez) return <small>Provjera cijene…</small>;
  if(rez.greska) return <span role="alert">{rez.greska}</span>;
  const d=rez.stavke[id];
  if(!d) return <b>Dio nije dostupan</b>;
  if(d.cijena>0 && (!d.vrijedi_do || Date.parse(d.vrijedi_do)>Date.now()))
    return <div><b className="dobijena-cijena">{cijena(d.cijena)}</b>{d.vrijedi_do && <div className="malo">Važi do {prikaziDatum(d.vrijedi_do, 'sekunde')}</div>}</div>;
  if(d.ceka) return <b role="status">Čekamo cijenu</b>;
  async function trazi(){
    R(true);
    try {await api('/servis/cijena',{metoda:'POST',tijelo:{dio_id:id}});}
    catch(e){alert(e.message);}
    finally {R(false);osvjezi();}
  }
  return <button type="button" className="dugme malo" disabled={radi} onClick={trazi}>Traži cijenu</button>;
}
