import {usePamtim} from '../../pamcenje.js';
import { datumZaApi, prikaziDatum } from '../../datum.mjs';
import {useEffect,useState} from 'react';
import {api} from '../../api.js';
import Izbor from '../../components/Izbor.jsx';
import {nazivVozila,upitModela} from '../../../../model.mjs';
import {BrziIzbor,DioPopravke} from './IzborPopravke.jsx';
import {Foto,stanje,posalji} from './NabavkaPolja.jsx';

export default function NoviZahtjev({izvor={},otvori}){
  const [vozila,V]=useState([]);
  const [model,M]=usePamtim('NoviZahtjev.model',izvor.vozilo||'');
  const [lista,L]=usePamtim('NoviZahtjev.lista',izvor.stavke||[]);
  const [slika,S]=usePamtim('NoviZahtjev.slika',izvor.slika);
  const [unos,U]=usePamtim('NoviZahtjev.unos','');
  const [sati,H]=usePamtim('NoviZahtjev.sati',24),[rok,R]=usePamtim('NoviZahtjev.rok',()=>prikaziDatum(Date.now()+86400000)),[sat,setSat]=usePamtim('NoviZahtjev.sat','12:00');
  const [obavijesti,O]=usePamtim('NoviZahtjev.obavijesti','prva');
  const [radi,B]=useState(false),[greska,E]=useState('');
  useEffect(()=>{api('/vozila').then(v=>{
    const rows=v.filter(x=>x.id).map(x=>({id:x.id,naziv:nazivVozila({...x,generacija:x.naziv,od_god:x.od,do_god:x.do})}));
    V(rows);
    if(izvor.gen&&!model) M(staro=>staro||rows.find(x=>x.id===izvor.gen)?.naziv||'');
  }).catch(e=>E(e.message));},[]);
  function dodaj(tekst){
    const niz=tekst.split(/[\n;]+/).map(v=>v.trim()).filter(Boolean);
    if(niz.length+lista.length>20){E('Najviše 20 dijelova po zahtjevu.');return;}
    L([...lista,...niz.map(naziv=>({naziv,stanje:0}))]);U('');E('');
  }
  const izmjena=(i,data)=>L(old=>old.map((s,j)=>i===j?{...s,...data}:s));
  async function salji(){
    B(true);E('');
    try{
      const gen=vozila.find(v=>v.naziv===model)?.id;
      if(!gen)throw new Error('Izaberite vozilo iz liste.');
      if(unos.trim())throw new Error('Prvo dodajte uneseni spisak.');
      const b={gen,stavke:lista,slika,obavijesti,popravka:izvor.popravka,
        rok:sati?new Date(Date.now()+sati*3600000):new Date(datumZaApi(rok)+'T'+sat)};
      if(!sati&&(!datumZaApi(rok)||!sat))throw new Error('Unesite datum u obliku dd.mm.yyyy i vrijeme.');
      if(!(b.rok>Date.now()))throw new Error('Izaberite rok u budućnosti.');
      const {broj}=await posalji('/pregled',b);
      if(!broj)throw new Error('Nema odgovarajućih otpada za ovaj izbor.');
      if(confirm('Odgovarajući otpadi ('+broj+'). Poslati zahtjev za '+lista.length+' dijelova?'))
        otvori((await posalji('',{...b,broj})).id);
    }catch(e){E(e.message);}finally{B(false);}
  }
  return <div className="pn-box">
    <h2>Novi zahtjev</h2>
    <Izbor naziv="Vozilo iz kataloga" primjer="Marka i model" value={model} promjena={M} izbor={vozila.map(x=>x.naziv)} normalizuj={upitModela} ponistiv/>
    <Foto value={slika} set={S}/>
    <small>Otpadi vide naziv servisa i grad. Izostavite kontakt i podatke mušterije sa slika.</small>
    <label>Spisak dijelova<textarea className="unos" rows="3" value={unos} onChange={e=>U(e.target.value)} placeholder="Zalijepite spisak, svaki dio ili OEM u novi red"/></label>
    <button className="dugme obrub" onClick={()=>dodaj(unos||' ')} disabled={!unos.trim()}>Dodaj spisak</button>
    <BrziIzbor stavke={lista} dodaj={dodaj}/>
    {lista.map((s,i)=><div className="pn-stavka" key={i}>
      <DioPopravke broj={i+1} naziv={s.naziv} postavi={naziv=>izmjena(i,{naziv})}/>
      <select className="unos" aria-label="Prihvatljivo stanje" value={s.stanje||0} onChange={e=>izmjena(i,{stanje:+e.target.value})}>
        {stanje.map((x,j)=><option key={x} value={j}>{x}</option>)}
      </select>
      <div className="pn-red"><Foto value={s.slika} set={slika=>izmjena(i,{slika})}/>
        <button className="dugme malo obrub" onClick={()=>L(lista.filter((_,j)=>i!==j))}>Ukloni</button></div>
    </div>)}
    <button className="dugme obrub" disabled={lista.length>=20} onClick={()=>L([...lista,{naziv:'',stanje:0}])}>+ Dio ili OEM</button>
    <label>Rok za ponude<select className="unos" value={sati} onChange={e=>H(+e.target.value)}>
      {[1,4,24,48,72].map(h=><option key={h} value={h}>{h} h</option>)}<option value="0">Prilagođeni rok</option>
    </select></label>
    {!sati&&<div className="pn-red">
      <label>Datum roka<input className="unos" placeholder="dd.mm.yyyy" maxLength={10} inputMode="numeric"
        value={rok} onChange={e=>{
          const cifre=e.target.value.replace(/[^0-9]/g,'').slice(0,8);
          R([cifre.slice(0,2),cifre.slice(2,4),cifre.slice(4)].filter(Boolean).join('.'));
        }}/></label>
      <label>Vrijeme<input className="unos" type="time" value={sat} onChange={e=>setSat(e.target.value)}/></label>
    </div>}
    <label>Telegram obavještenja<select className="unos" value={obavijesti} onChange={e=>O(e.target.value)}>
      <option value="prva">Prva ponuda i sažetak po isteku</option><option value="sve">Svaka ponuda</option><option value="rok">Samo po isteku</option>
    </select></label>
    {greska&&<div role="alert" className="greska">{greska}</div>}
    <button disabled={radi||!lista.length||lista.length>20} className="dugme" onClick={salji}>{radi?'Provjera…':'Pronađi odgovarajuće otpade'}</button>
  </div>;
}
