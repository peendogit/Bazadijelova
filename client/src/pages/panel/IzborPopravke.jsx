import { kataloski } from '../../../../kataloski.mjs';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { nazivVozila, upitModela } from '../../../../model.mjs';
import { api, qs } from '../../api.js';
import Izbor, { lista, normalno } from '../../components/Izbor.jsx';

export function Ponuda({vozilo,naziv}) {
  const oem=kataloski(naziv);
  if (!naziv.trim() || (!oem && !vozilo.trim())) return null;
  const filteri=oem ? {oem,tacno:'1'} : {model:vozilo.trim(),q:naziv.trim()};
  return <Link target="_blank" rel="noopener" to={'/dijelovi'+qs(filteri)}
    aria-label={oem?'Pronađi OEM '+oem:'Pronađi '+naziv+' za '+vozilo}>
    {oem?'Pronađi po OEM broju':'Pronađi u ponudi'} ↗</Link>;
}

export function DioPopravke({naziv,broj,postavi}) {
  return <Izbor naziv={'Dio '+broj+' · naziv ili OEM'} primjer="Naziv ili kataloški broj"
    required maxLength={100} value={naziv} izbor={[]} oem={/\d/.test(naziv)}
    promjena={(v,izabrano)=>postavi(izabrano && !kataloski(v)?'OEM '+v:v)}/>;
}

export function Model({value,promjena}) {
  const [modeli,set]=useState([]);
  useEffect(()=>{
    const c=new AbortController();
    api('/vozila',{signal:c.signal}).then(rows=>set(lista(rows.filter(v=>v.model).map(v=>
      nazivVozila({...v,generacija:v.naziv,od_god:v.od,do_god:v.do}))))).catch(()=>{});
    return ()=>c.abort();
  },[]);
  return <>
    <Izbor naziv="Model vozila" primjer="Izaberite ili upišite svoj model" value={value}
      izbor={modeli} normalizuj={upitModela} promjena={promjena} ponistiv required maxLength={100}/>
    <small className="tiho">Opis vozila se šalje otpadu. Podatke mušterije unesite samo u internu oznaku.</small>
  </>;
}

const cesti=['Far','Branik','Hauba','Blatobran','Retrovizor','Vrata','Hladnjak','Alternator','Anlaser','Turbina','Motor','Mjenjač'];

export function BrziIzbor({stavke,dodaj}) {
  const [tipovi,set]=useState([]);
  const [tekst,trazi]=useState('');
  const [sve,prosiri]=useState(false);
  useEffect(()=>{
    const c=new AbortController();
    api('/tipovi',{signal:c.signal}).then(rows=>set(rows.map(t=>({
      naziv:t.naziv,kljuc:normalno([t.naziv,...(t.nazivi||[])].join(' '))
    })))).catch(()=>{});
    return ()=>c.abort();
  },[]);
  const izbor=useMemo(()=>{
    const upit=normalno(tekst);
    if (upit) return tipovi.filter(t=>t.kljuc.includes(upit)).map(t=>t.naziv);
    return sve ? tipovi.map(t=>t.naziv) : cesti;
  },[tipovi,tekst,sve]);
  const izabrani=new Set(stavke.map(s=>normalno(s.naziv)));
  return <div className="rad-brzo">
    <label>Brzi izbor dijelova<input className="unos" type="search" placeholder="Traži po nazivu ili sinonimu"
      value={tekst} onChange={e=>trazi(e.target.value)} onKeyDown={e=>{if(e.key==='Enter') e.preventDefault();}}/></label>
    <div className="rad-red">
      {izbor.map(n=>{
        const ima=izabrani.has(normalno(n));
        return <button type="button" className={'dugme malo'+(ima?'':' obrub')} key={n}
          disabled={ima||stavke.length>=100} onClick={()=>dodaj(n)}>{ima?'✓ ':''}{n}</button>;
      })}
      {!izbor.length && <small>Upišite naziv ili OEM ručno u polje dijela.</small>}
    </div>
    {!tekst && !!tipovi.length && <button type="button" className="rad-svi" onClick={()=>prosiri(!sve)}>
      {sve?'Česti dijelovi':'Svi tipovi dijelova'}</button>}
  </div>;
}

const sabloni={
  'Prednji udar':['Prednji branik','Hauba','Lijevi far','Desni far','Maska','Hladnjak vode'],
  'Zadnji udar':['Zadnji branik','Gepek','Lijevo stop svjetlo','Desno stop svjetlo'],
  'Bočni udar':['Prednja vrata','Zadnja vrata','Blatobran','Retrovizor','Prag'],
  'Veliki servis':['Zupčasti remen','Španer','Pumpa vode','PK remen'],
  'Zamjena motora':['Motor','Anlaser','Alternator','Turbina','Zamajac','Kvačilo']
};

export function Sabloni({stavke,dodaj}) {
  const [tip,odaberi]=useState('');
  const [izbor,oznaci]=useState([]);
  const ima=n=>stavke.some(s=>normalno(s.naziv)===normalno(n));
  const novi=izbor.filter(n=>!ima(n));
  return <div>
    <label>Šablon popravke<select className="unos" value={tip} onChange={e=>{
      odaberi(e.target.value);
      oznaci(sabloni[e.target.value]||[]);
    }}>
      <option value="">Izaberite po potrebi</option>
      {Object.keys(sabloni).map(n=><option key={n}>{n}</option>)}
    </select></label>
    {tip && <div className="rad-brzo">
      {sabloni[tip].map(n=><label className="rad-izbor" key={n}>
        <input type="checkbox" disabled={ima(n)} checked={ima(n)||izbor.includes(n)}
          onChange={e=>oznaci(e.target.checked?[...izbor,n]:izbor.filter(x=>x!==n))}/>{n}
      </label>)}
      <button type="button" className="dugme" disabled={!novi.length || novi.length+stavke.filter(s=>s.naziv||s.cijena||Number(s.kom)!==1).length>100}
        onClick={()=>{dodaj(novi);odaberi('');}}>Dodaj označene ({novi.length})</button>
    </div>}
  </div>;
}
