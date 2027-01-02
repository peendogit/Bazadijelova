import {useEffect,useState} from 'react';
import {api} from '../../api.js';
import {Slika,Foto,datum,put,posalji} from './NabavkaPolja.jsx';

export default function Razgovor({z,t,prodavac}){
  const [otvoren,O]=useState(false),[lista,L]=useState([]),[tekst,T]=useState(''),[slika,S]=useState(null);
  const [stavka,I]=useState(''),[kontakt,K]=useState(t.kontakt),[radi,R]=useState(false),[greska,E]=useState('');
  const [novo,N]=useState(prodavac?t.novo_otpad:t.novo_servis);
  const url='/'+z.id+'/'+t.otpad;
  async function ucitaj(prije){
    try{
      const rows=await api(put+url+'/poruke'+(prije?'?prije='+prije:''));
      L(old=>prije?[...rows,...old]:rows);N(false);
    }catch(e){E(e.message);}
  }
  useEffect(()=>{if(otvoren)ucitaj();},[otvoren]);
  async function akcija(kontakt){
    R(true);E('');
    try{
      if(kontakt){
        if(!confirm('Otkriti broj telefona otpadu '+t.naziv+'?'))return;
        await posalji(url+'/kontakt',{});K(true);
      }else{
        await posalji(url+'/poruke',{tekst,slika,stavka:stavka===''?null:+stavka});
        S(null);T('');await ucitaj();
      }
    }catch(e){E(e.message);}finally{R(false);}
  }
  return <>
    <button className="dugme obrub" onClick={()=>O(!otvoren)}>{otvoren?'Zatvori poruke':novo?'Nova poruka':'Privatne poruke'}</button>
    {otvoren&&<div className="pn-stavka">
      {lista.length>=20&&lista.length%20===0&&<button className="dugme obrub malo" onClick={()=>ucitaj(lista[0].id)}>Starije poruke</button>}
      {lista.map(m=><div key={m.id} className={m.prodavac===prodavac?'info':'pn-stavka'}>
        <small>{m.prodavac?t.naziv:z.servis} · {datum(m.vrijeme)} · {z.stavke[m.stavka]?.naziv}</small>
        {m.tekst}<Slika src={m.slika} naziv="poruku"/>
      </div>)}
      <button className="dugme obrub malo" onClick={()=>ucitaj()}>Osvježi poruke</button>
      <select className="unos" aria-label="Dio uz poruku" value={stavka} onChange={e=>I(e.target.value)}>
        <option value="">Cijeli zahtjev</option>{z.stavke.map((x,i)=><option key={i} value={i}>{x.naziv}</option>)}
      </select>
      <textarea className="unos" placeholder="Privatna poruka" maxLength="1000" value={tekst} onChange={e=>T(e.target.value)}/>
      <Foto value={slika} set={S}/>
      <button className="dugme" disabled={radi||(!tekst.trim()&&!slika)} onClick={()=>akcija(false)}>Pošalji poruku</button>
      {!prodavac&&(kontakt?<small>Telefon je dostupan ovom otpadu.</small>:<button disabled={radi} className="dugme obrub" onClick={()=>akcija(true)}>Dozvoli telefonski kontakt</button>)}
      {greska&&<div className="greska">{greska}</div>}
    </div>}
  </>;
}
