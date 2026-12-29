import { obracun, prikaz } from './obracun.mjs';
import { Model, BrziIzbor, Ponuda, Sabloni } from './IzborPopravke.jsx';
import { useState } from 'react';
import { useApp } from '../../store.jsx';

const stavka = () => ({naziv:'',kom:1,cijena:''});

export function Trosak({p}) {
  const {dijelovi,razlika,ukupno,rad,ostalo,dostava}=obracun(p);
  const nema=p.stavke.filter(s=>!s.cijena).length;
  if (!Number.isFinite(ukupno)) return <span>Provjerite iznose.</span>;
  return <div className="info">
    Nabavka {prikaz(dijelovi,p.valuta)} · Dostava {prikaz(dostava,p.valuta)}
    <div>Rad {prikaz(rad,p.valuta)} · Ostalo {prikaz(ostalo,p.valuta)}</div>
    <div>Zarada na dijelovima {prikaz(razlika,p.valuta)}</div>
    <div><strong>{nema?'Poznati troškovi':'Ukupno'} · {prikaz(ukupno,p.valuta)}</strong></div>
    {!!nema && <small>Stavke bez cijene ({nema}) nisu uračunate.</small>}
  </div>;
}

function Novac({naziv,v,postavi}) {
  return <label>{naziv}<input className="unos" inputMode="decimal" pattern="[0-9]{1,8}([.,][0-9]{1,2})?"
    title="Najviše 8 cifara i dvije decimale" placeholder="—" value={v} onChange={e=>postavi(e.target.value)}/></label>;
}

export default function Popravka({red,sacuvaj,nazad,radi}) {
  const {valuta}=useApp();
  const [p,set]=useState(()=>({km:'',marza:'',dostava:'',vozilo:'',oznaka:'',rad:'',ostalo:'',valuta,stavke:[stavka()],...red.podaci}));
  const izmijeni=(i,x)=>set({...p,stavke:p.stavke.map((s,j)=>i===j?{...s,...x}:s)});
  function dodaj(nazivi) {
    const stavke=[...p.stavke];
    for(const naziv of nazivi) {
      const i=stavke.findIndex(s=>!s.naziv.trim() && !s.cijena && Number(s.kom)===1);
      if(i>=0) stavke[i]={...stavke[i],naziv};
      else if(stavke.length<100) stavke.push({...stavka(),naziv});
    }
    set({...p,stavke});
  }
  return <form onSubmit={e=>{
    e.preventDefault();
    sacuvaj({...p,stavke:p.stavke.map(s=>({...s,kom:Number(s.kom)}))});
  }}>
    <fieldset disabled={radi} className="nalog-kartica">
      <b>{red.id?'Uredi popravku':'Nova popravka'} · {p.valuta}</b>
      <Model value={p.vozilo} promjena={vozilo=>set({...p,vozilo})}/>
      <label>Interna oznaka mušterije ili vozila (privatno)<input className="unos" maxLength={100}
        value={p.oznaka} onChange={e=>set({...p,oznaka:e.target.value})}/></label>
      <label>Kilometraža (opciono)<input className="unos" inputMode="numeric" pattern="[0-9]{0,7}" value={p.km}
        onChange={e=>set({...p,km:e.target.value})}/></label>
      {p.vozilo.trim() && <>
        <Sabloni stavke={p.stavke} dodaj={dodaj}/>
        <BrziIzbor stavke={p.stavke} dodaj={naziv=>dodaj([naziv])}/>
      </>}
      {p.stavke.map((s,i)=><div className="rad-stavka" key={i}>
        <label>Dio {i+1} · naziv ili OEM<input className="unos" required maxLength={100}
          value={s.naziv} onChange={e=>izmijeni(i,{naziv:e.target.value})}/></label>
        <label>Kom.<input className="unos" type="number" min="1" max="999" required
          value={s.kom} onChange={e=>izmijeni(i,{kom:e.target.value})}/></label>
        <Novac naziv="Po komadu" v={s.cijena} postavi={cijena=>izmijeni(i,{cijena})}/>
        <button type="button" className="dugme obrub" aria-label={'Ukloni dio '+(i+1)} disabled={p.stavke.length===1}
          onClick={()=>set({...p,stavke:p.stavke.filter((_,j)=>i!==j)})}>×</button>
        <Ponuda vozilo={p.vozilo} naziv={s.naziv}/>
      </div>)}
      <button className="dugme obrub" type="button" disabled={p.stavke.length>=100}
        onClick={()=>set({...p,stavke:[...p.stavke,stavka()]})}>+ Dodaj dio</button>
      <div className="rad-iznosi">
        <Novac naziv="Dostava" v={p.dostava} postavi={dostava=>set({...p,dostava})}/>
        <Novac naziv="Dodatak na nabavnu cijenu (%)" v={p.marza} postavi={marza=>set({...p,marza})}/>
        <Novac naziv="Rad"  v={p.rad} postavi={rad=>set({...p,rad})}/>
        <Novac naziv="Ostali troškovi" v={p.ostalo} postavi={ostalo=>set({...p,ostalo})}/>
      </div>
      <Trosak p={p}/>
      <div className="rad-red"><button className="dugme">Sačuvaj</button>
        <button className="dugme obrub" type="button" onClick={nazad}>Odustani</button></div>
    </fieldset>
  </form>;
}
