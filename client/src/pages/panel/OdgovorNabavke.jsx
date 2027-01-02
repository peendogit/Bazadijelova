import {usePamtim} from '../../pamcenje.js';
import {prikaziDatum} from '../../datum.mjs';
import {useEffect,useState} from 'react';
import {api} from '../../api.js';
import {Artikal,Foto,Slika,stanje,uslovi,put,novac,posalji} from './NabavkaPolja.jsx';
import {centi} from './obracun.mjs';


function Zaliha({z,i,izaberi}){
  const [q,Q]=usePamtim('izbor.'+z.id+'.'+i+'.q',''),[lista,L]=useState(null);
  const [sve,S]=usePamtim('izbor.'+z.id+'.'+i+'.sve',false),[stranica,P]=usePamtim('izbor.'+z.id+'.'+i+'.stranica',1);
  function pretraga(q,sve,stranica=1){
    Q(q);S(sve);P(stranica);L(null);
  }
  useEffect(()=>{
    const c=new AbortController();
    const params=new URLSearchParams({q,sve:sve?'1':'0',stranica});
    const h=setTimeout(()=>api(put+'/'+z.id+'/zaliha/'+i+'?'+params,{signal:c.signal})
      .then(r=>{if(!c.signal.aborted)L(r);}).catch(()=>{if(!c.signal.aborted)L(false);}),q?300:0);
    return ()=>{clearTimeout(h);c.abort();};
  },[q,z.id,i,sve,stranica]);
  return <div className="pn-box">
    <div className="rad-red">
      <button className={'dugme malo'+(sve?' obrub':'')} aria-pressed={!sve} onClick={()=>sve&&pretraga('',false)}>Prijedlozi</button>
      <button className={'dugme malo'+(sve?'':' obrub')} aria-pressed={sve} onClick={()=>!sve&&pretraga('',true)}>Cijela zaliha</button>
    </div>
    <input className="unos" type="search" value={q} maxLength={100} aria-label="Pretraži cijelu zalihu" placeholder="Naziv, šifra, OEM ili Internet ID" onChange={e=>pretraga(e.target.value,true)}/>
    <small>{sve?'Svi modeli i kataloški brojevi. Provjerite odgovara li dio.':'Prijedlozi uključuju i druge izvedbe iste generacije. Kucanjem pretražujete cijelu zalihu.'}</small>
    {lista===null?'Pretraga…':!lista?'Greška pri učitavanju zalihe.':!lista.length?'Nema artikala za ovaj izbor.':
      lista.map(s=><div className="pn-red" key={s.id}><Artikal s={s}/>{s.ponudjen&&<small className="info">Ponuđeno drugom kupcu · {s.ponudjen.ime} · {s.ponudjen.cijena} KM · {prikaziDatum(s.ponudjen.vrijeme,true)}</small>}<button className="dugme malo" onClick={()=>izaberi(s)}>
        Poveži {+s.cijena_km>0&&'· '+s.cijena_km+' KM'}</button></div>)}
    {(stranica>1||lista?.length===40)&&<div className="rad-red">
      {stranica>1&&<button className="dugme malo obrub" onClick={()=>pretraga(q,sve,stranica-1)}>Prethodna</button>}
      <small>Stranica {stranica}</small>
      {lista?.length===40&&<button className="dugme malo obrub" onClick={()=>pretraga(q,sve,stranica+1)}>Sljedeća</button>}
    </div>}
  </div>;
}
const polje=n=>n==null?'':String(n/100);
function Iznos({naziv,v,set}){
  return <label>{naziv} (KM)<input className="unos" inputMode="decimal" value={v} onChange={e=>{if(/^\d{0,6}([.,]\d{0,2})?$/.test(e.target.value)) set(e.target.value);}}/></label>;
}

export default function OdgovorNabavke({z,t,osvjezi}){
  const p=t.ponuda;
  const nacrt='ponuda.'+z.id+'.'+t.verzija+'.'+(t.narudzba||0)+'.';
  const [obrada,brojObrada]=useState(0);
  const [lista,L]=usePamtim(nacrt+'lista',()=>z.stavke.map((_,i)=>{
    const s=p?.stavke[i];return s?{...s,km:polje(s.cijena)}:null;
  }));
  const [izbor,I]=usePamtim(nacrt+'izbor',-1),[uslov,U]=usePamtim(nacrt+'uslov',p?.uslov||'pojedinacno');
  const [popust,P]=usePamtim(nacrt+'popust',polje(p?.popust)),[dostava,D]=usePamtim(nacrt+'dostava',polje(p?.dostava));
  const [radi,R]=useState(false),[greska,E]=useState('');
  const zakljucano=t.narudzba||new Date(z.rok)<=Date.now();
  const set=(i,v)=>{L(old=>old.map((x,j)=>j===i?v:x));};
  const ukupno=lista.reduce((a,s)=>a+centi(s?.km),0)+centi(dostava)-(uslov==='popust'?centi(popust):0);
  async function snimi(){
    R(true);E('');
    try{
      await posalji('/'+z.id+'/ponuda',{verzija:t.verzija,uslov,popust:centi(popust),dostava:centi(dostava),
        stavke:lista.map(s=>s&&{id:s.id,slika:s.id?null:s.slika,foto:s.id?s.foto:null,opis:s.opis,cijena:centi(s.km)})},'PUT');
      await osvjezi('Ponuda je poslana.');
    }catch(e){E(e.message);}finally{R(false);}
  }
  return <div className="pn-box">
    <b>{p?'Poslana ponuda · v'+t.verzija:'Pripremite ponudu'} {t.vidio===t.verzija&&p?'· pregledana':''}</b>
    {z.stavke.map((x,i)=>{
      const s=lista[i];
      return <div className="pn-stavka" key={i}>
        <strong>{i+1}. {x.naziv}</strong><small>{stanje[x.stanje]}</small><Slika src={x.slika} naziv={x.naziv}/>
        {s?.id&&<Artikal s={s}/>}
        {s?.nedostupan&&<strong className="greska">Nedostupan artikal</strong>}
        {!zakljucano&&<>
          <div className="rad-red">
            <button className="dugme malo" onClick={()=>I(izbor===i?-1:i)}>{izbor===i?'Zatvori':s?.id?'Zamijeni artikal':'Poveži iz zalihe'}</button>
            {(!s||s.id)&&<button className="dugme malo obrub" onClick={()=>{set(i,{km:''});I(-1);}}>Ručna ponuda</button>}
            {s&&<button className="dugme malo obrub" onClick={()=>{set(i,null);I(-1);}}>Nemam</button>}
          </div>
          {izbor===i&&<Zaliha z={z} i={i} izaberi={d=>{set(i,{...d,sifra:d.interna_sifra,km:+d.cijena_km?String(d.cijena_km):''});I(-1);}}/>}
        </>}
        {!s?<small>Nemam</small>:zakljucano?<><b>{novac(s.cijena)}</b><Slika src={s.foto||(!s.id&&s.slika)} naziv={x.naziv}/>{s.opis}</>:<>
          <small>{s.id?'Dodatna slika samo za servis':'Ručna ponuda ostaje privatna i ne stvara oglas.'}</small>
          <Foto value={s.id?s.foto:s.slika} obrada={brojObrada}
            set={foto=>L(old=>old.map((x,j)=>i===j&&x&&x.id===s.id?{...x,[s.id?'foto':'slika']:foto}:x))}/>
          <Iznos naziv="Privatna cijena" v={s.km} set={km=>set(i,{...s,km})}/>
          <input className="unos" maxLength="300" placeholder="Stanje i napomena" value={s.opis||''} onChange={e=>set(i,{...s,opis:e.target.value})}/>
        </>}
      </div>;
    })}
    {!zakljucano&&<>
      <select aria-label="Uslovi prodaje" className="unos" value={uslov} onChange={e=>U(e.target.value)}>{Object.entries(uslovi).map(([v,x])=><option key={v} value={v}>{x}</option>)}</select>
      {uslov==='popust'&&<Iznos naziv="Popust za sve ponuđene dijelove" v={popust} set={P}/>}
      <Iznos naziv="Fiksna dostava po pošiljci" v={dostava} set={D}/>
    </>}
    <strong>Ukupno sa dostavom · {novac(ukupno)}</strong>
    {greska&&<div className="greska">{greska}</div>}
    {!zakljucano&&<button className="dugme" disabled={radi||obrada>0||!lista.some(Boolean)||!dostava||lista.some(s=>s&&(!centi(s.km)||s.nedostupan))}
      onClick={snimi}>{p?'Pošalji izmijenjenu ponudu':'Pošalji ponudu'}</button>}
  </div>;
}
