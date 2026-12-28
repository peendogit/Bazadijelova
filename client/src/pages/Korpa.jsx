import Mjesto from "../components/Mjesto.jsx";
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { internetId } from '../../../internet-id.mjs';
import { api, dioUrl } from '../api.js';
import { useApp } from '../store.jsx';
import { odobren, useCijene, CijenaServisa } from '../components/Servis.jsx';

function KorpaOtpada({lista,rez,osvjezi,gotovo}) {
  const {korisnik:k,izbaciIzKorpe,cijena}=useApp();
  const otpad=lista[0].otpad_id;
  const ids=lista.map(d=>d.id);
  const kljuc=ids.join(',');
  const [licno,L]=useState(false);
  const [kurir,K]=useState('');
  const [posta,P]=useState(null);
  const [greska,E]=useState('');
  const [radi,R]=useState(false);
  const [krug,B]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    P(null);
    api('/postarina',{metoda:'POST',tijelo:{stavke:ids},signal:c.signal})
      .then(rows=>{if(!c.signal.aborted)P({kljuc,p:rows.find(x=>x.otpad_id===otpad)});})
      .catch(e=>{if(!c.signal.aborted) E(e.message);});
    return ()=>c.abort();
  },[kljuc,krug]);
  const p=posta?.kljuc===kljuc && posta.p;
  const opcije=p?.opcije||[];
  const izbor=opcije.find(x=>String(x.id)===kurir)||opcije[0];
  const mozeLicno=rez?.stavke?.[ids[0]]?.licno_preuzimanje;
  const preuzimanje=licno && mozeLicno;
  const dostava=preuzimanje ? 0 : !p || p.nepoznato ? null : izbor?.cijena_km ?? null;
  const cijene=rez?.stavke||{};
  const spremna=ids.every(id=>{
    const d=cijene[id];
    return d?.otpad_id===otpad && d.cijena>0 && (!d.vrijedi_do || Date.parse(d.vrijedi_do)>Date.now());
  }) && Boolean(preuzimanje || p);
  const suma=ids.reduce((n,id)=>n+Number(cijene[id]?.cijena||0),0);
  async function posalji(e){
    e.preventDefault();
    if(!spremna || radi) return;
    R(true);E('');
    try{
      const tijelo={...Object.fromEntries(new FormData(e.target)),nacin:preuzimanje?'licno':'dostava',stavke:ids,
        cijene:Object.fromEntries(ids.map(id=>[id,cijene[id].cijena])),kuriri:{[otpad]:izbor?.id},dostava};
      const r=await api('/narudzbe',{metoda:'POST',tijelo});
      gotovo(r.narudzbe[0],ids);
    } catch(err){E(err.message);osvjezi();B(x=>x+1);}
    finally {R(false);}
  }
  return <form onSubmit={posalji} className={'kartica kartica-tijelo b2b-korpa'+(spremna?' spremna':'')}>
    <div className="traka"><h2>{lista[0].otpad}</h2>{spremna && <b className="n-ok">✓ Spremno za narudžbu</b>}</div>
    {lista.map(d=><div key={d.id} className="n-red">
      <div><Link to={dioUrl(d)}><b>{d.naziv}</b></Link><div className="tiho">{internetId(d.id,otpad)}</div></div>
      <CijenaServisa id={d.id} rez={rez} osvjezi={osvjezi}/>
      <button type="button" className="dugme malo obrub" disabled={radi} onClick={()=>izbaciIzKorpe(d.id)}>Ukloni</button>
    </div>)}
    <div className="b2b-polja">
      <label>Preuzimanje<select className="unos" value={preuzimanje?'licno':'dostava'} onChange={e=>L(e.target.value==='licno')}>
        <option value="dostava">Brza pošta</option>{mozeLicno && <option value="licno">Lično preuzimanje</option>}
      </select></label>
      {!preuzimanje && opcije.length>0 && <label>Kurir<select className="unos" value={izbor.id} onChange={e=>K(e.target.value)}>
        {opcije.map(x=><option key={x.id} value={x.id}>{x.naziv} · {x.cijena_km==null?'Po dogovoru':cijena(x.cijena_km)}</option>)}
      </select></label>}
    </div>
    <div className="n-red"><span>Dijelovi s cijenom</span><b>{cijena(suma)}</b></div>
    {!preuzimanje && <p>{!p?'Provjera dostave…':dostava===null?'Dostava po dogovoru. Otpad može naknadno upisati informativni iznos.':'Poštarina · '+cijena(dostava)}</p>}
    <details open={!preuzimanje && !k.servis.postanski_broj}><summary>Podaci za slanje · izmijeni za ovu narudžbu</summary>
      <div className="b2b-polja">
        {Object.entries({ime:'Kontakt osoba',telefon:'Telefon',email:'Email',adresa:'Ulica i broj',napomena:'Napomena'}).map(([key,label])=>
          <label key={key}>{label}<input className="unos" name={key} defaultValue={k.servis[key]||k[key]||''}/></label>)}
        <Mjesto pocetno={k.servis} obavezno={!preuzimanje} />
      </div>
    </details>
    <p>{k.servis.naziv}</p>
    {greska && <p className="greska" role="alert">{greska}</p>}
    <div className="traka"><b>{spremna ? cijena(suma+(dostava||0))+(dostava===null?' + dostava po dogovoru':''):'Potrebne su sve cijene'}</b>
      <button className="dugme" disabled={radi || !spremna}>{radi?'Slanje…':'Poruči'}</button>
    </div>
  </form>;
}

export default function Korpa(){
  const {korpa,setKorpa,korisnik}=useApp();
  const [rez,osvjezi]=useCijene(korpa.map(d=>d.id));
  const [poslano,S]=useState([]);
  if(!odobren(korisnik)) return <Link to={korisnik?'/moj-nalog':'/prijava'}>Korpa je dostupna odobrenim servisima i otpadima.</Link>;
  const grupe=new Map();
  for (const d of korpa) {
    if(!grupe.has(d.otpad_id)) grupe.set(d.otpad_id,[]);
    grupe.get(d.otpad_id).push(d);
  }
  function gotovo(n,ids){
    S(staro=>[...staro,n]);
    setKorpa(k=>k.filter(d=>!ids.includes(d.id)));
  }
  return <><h1>Korpa po otpadu</h1>
    {poslano.map(n=><p key={n.id} className="uspjeh">Narudžba #{n.id} · {n.otpad} je poslata. <Link to={korisnik.uloga === "otpad" ? "/panel/kupovine" : "/moj-nalog"}>Moje narudžbe</Link></p>)}
    {!korpa.length && <p>Korpa je prazna. <Link to="/dijelovi">Pretraži dijelove</Link></p>}
    {[...grupe].map(([id,lista])=><KorpaOtpada key={id} lista={lista} rez={rez} osvjezi={osvjezi} gotovo={gotovo}/>)}
  </>;
}
