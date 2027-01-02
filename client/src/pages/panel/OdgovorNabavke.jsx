import {lijeno} from '../../lijeno.js';
import {Suspense,useEffect,useState} from 'react';
import {api} from '../../api.js';
import {Artikal,Foto,Slika,stanje,uslovi,put,novac,posalji} from './NabavkaPolja.jsx';
import {centi} from './obracun.mjs';

const NoviOglas=lijeno('NoviOglas',()=>import('./Dijelovi.jsx').then(m=>({default:m.FormaDijela})));

function Zaliha({z,i,izaberi}){
  const [q,Q]=useState(''),[lista,L]=useState(null);
  useEffect(()=>{
    const c=new AbortController();
    const h=setTimeout(()=>api(put+'/'+z.id+'/zaliha/'+i+'?q='+encodeURIComponent(q),{signal:c.signal})
      .then(L).catch(()=>{if(!c.signal.aborted)L(false);}),200);
    return ()=>{clearTimeout(h);c.abort();};
  },[q,z.id,i]);
  return <div className="pn-box">
    <input className="unos" type="search" value={q} placeholder="Naziv, šifra ili OEM" onChange={e=>{L(null);Q(e.target.value);}}/>
    {lista===null?'Pretraga…':!lista?'Greška pri učitavanju zalihe.':!lista.length?'Nema artikala za ovaj izbor.':
      lista.map(s=><div className="pn-red" key={s.id}><Artikal s={s}/><button className="dugme malo" onClick={()=>izaberi(s)}>
        Poveži {+s.cijena_km>0&&'· '+s.cijena_km+' KM'}</button></div>)}
    {lista?.length===40&&<small>Prvih 40 artikala. Suzite pretragu.</small>}
  </div>;
}
const polje=n=>n==null?'':String(n/100);
function Iznos({naziv,v,set}){
  return <label>{naziv} (KM)<input className="unos" inputMode="decimal" value={v} onChange={e=>{if(/^\d{0,6}([.,]\d{0,2})?$/.test(e.target.value)) set(e.target.value);}}/></label>;
}

export default function OdgovorNabavke({z,t,osvjezi}){
  const [oglas,G]=useState(null);
  const p=t.ponuda;
  const [lista,L]=useState(z.stavke.map((_,i)=>{
    const s=p?.stavke[i];return s?{...s,km:polje(s.cijena)}:null;
  }));
  const [izbor,I]=useState(-1),[uslov,U]=useState(p?.uslov||'pojedinacno');
  const [popust,P]=useState(polje(p?.popust)),[dostava,D]=useState(polje(p?.dostava));
  const [radi,R]=useState(false),[greska,E]=useState('');
  const zakljucano=t.narudzba||new Date(z.rok)<=Date.now();
  const set=(i,v)=>{L(old=>old.map((x,j)=>j===i?v:x));};
  const ukupno=lista.reduce((a,s)=>a+centi(s?.km),0)+centi(dostava)-(uslov==='popust'?centi(popust):0);
  async function snimi(){
    R(true);E('');
    try{
      await posalji('/'+z.id+'/ponuda',{verzija:t.verzija,uslov,popust:centi(popust),dostava:centi(dostava),
        stavke:lista.map(s=>s&&{id:s.id,slika:s.id?null:s.slika,opis:s.opis,cijena:centi(s.km)})},'PUT');
      await osvjezi('Ponuda je poslana.');
    }catch(e){E(e.message);}finally{R(false);}
  }
  return <div className="pn-box">
    {oglas&&<Suspense fallback={<small>Učitavanje…</small>}><NoviOglas dio={oglas.dio} onZatvori={()=>G(null)}
      onSnimljeno={d=>{set(oglas.i,{...lista[oglas.i],id:d.id,slika:d.slike?.[0],naziv:d.naziv,oem:d.oem});G(null);}}/></Suspense>}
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
        {!s?<small>Nemam</small>:zakljucano?<><b>{novac(s.cijena)}</b>{s.opis}</>:<>
          {!s.id&&<Foto value={s.slika} set={slika=>set(i,{...s,slika})}/>}
          {!s.id&&<button className="dugme obrub malo" onClick={()=>G({i,dio:{naziv:x.naziv,marka_id:z.marka_id,generacija_id:z.gen}})}>Objavi kao oglas</button>}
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
    {!zakljucano&&<button className="dugme" disabled={radi||!lista.some(Boolean)||!dostava||lista.some(s=>s&&(!centi(s.km)||s.nedostupan))}
      onClick={snimi}>{p?'Pošalji izmijenjenu ponudu':'Pošalji ponudu'}</button>}
  </div>;
}
