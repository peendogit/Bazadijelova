import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams, Navigate } from 'react-router-dom';
import { vrste, oznake, poljaTocka } from '../../../tockovi.mjs';
import { api, qs } from '../api.js';
import { DioKartica, Ucitavanje } from '../components/Zajednicko.jsx';
import { usePovratak } from '../povratak.js';
import { useApp } from '../store.jsx';

const poredak = new Intl.Collator('bs',{numeric:true}).compare;
const grupe = ['','Iste mjere šarafa i centralne rupe','Veća centralna rupa · provjeriti centrirni prsten','Isti raspored šarafa · provjeriti centralnu rupu'];
const put = k => '/tockovi/'+(k==='rezervni'?'rezervni-tocak':k);
function Izbor({naziv,vrijednost,izbor,promijeni,prazno='Sve',disabled=false}) {
  return <label>{naziv}<select className="unos" value={vrijednost||''} disabled={disabled} onChange={e=>promijeni(e.target.value)}>
    <option value="">{prazno}</option>
    {izbor.map(x=>Array.isArray(x)?<option key={x[0]} value={x[0]}>{x[1]}</option>:<option key={x}>{x}</option>)}
  </select></label>;
}

export default function Tockovi() {
  const { vrsta='felne' }=useParams();
  const k=vrsta==='rezervni-tocak'?'rezervni':vrsta;
  return Object.hasOwn(vrste,k) ? <Spisak key={k} k={k}/> : <Navigate replace to="/tockovi/felne"/>;
}

function Spisak({k}) {
  const [sp,postavi]=useSearchParams();
  const f=Object.fromEntries(sp);
  const { obavijest }=useApp();
  const { mreza,zapamti,snimak }=usePovratak();
  const kljuc=qs({...f,tocak:k});
  const [rez,setRez]=useState(snimak?.kljuc===kljuc?snimak:null);
  const [opcije,setOpcije]=useState(null);
  const [greska,E]=useState('');
  const data=rez?.kljuc===kljuc ? rez.data : null;
  useEffect(()=>{
    const c=new AbortController();
    api('/tockovi/opcije?tocak='+k,{signal:c.signal}).then(setOpcije)
      .catch(e=>{if (!c.signal.aborted) E(e.message);});
    return ()=>c.abort();
  },[k]);
  useEffect(()=>{
    const c=new AbortController();
    E('');
    api('/tockovi'+kljuc,{signal:c.signal}).then(data=>setRez({kljuc,data}))
      .catch(e=>{if (!c.signal.aborted) E(e.message);});
    return ()=>c.abort();
  },[kljuc]);
  function izmijeni(izmjene) {
    const n=new URLSearchParams(sp);
    n.delete('strana');
    for (const [ime,v] of Object.entries(izmjene)) v?n.set(ime,v):n.delete(ime);
    postavi(n);
  }
  const vozila=opcije?.vozila||[];
  const v=vozila.find(x=>x.id===f.vozilo);
  const marka=v?.marka||f.proizvodjac;
  const marke=[...new Set(vozila.map(x=>x.marka))].sort(poredak);
  const modeli=vozila.filter(x=>x.marka===marka).map(x=>[x.id,x.naziv+' ('+x.od+'–'+(x.kraj||'')+')']).sort((a,b)=>poredak(a[1],b[1]));
  const polja=poljaTocka(k).filter(x=>!['model_gume','dot','sara','indeks_gume','komada'].includes(x) && !(marka && ['centar','raspored'].includes(x)));
  async function podijeli() {
    try {
      if (navigator.share) await navigator.share({title:vrste[k],url:location.href});
      else { await navigator.clipboard.writeText(location.href); obavijest('Link je kopiran'); }
    } catch(e) { if (e.name!=='AbortError') obavijest('Kopirajte adresu iz preglednika'); }
  }
  const stranica=n=>{izmijeni({strana:n});document.getElementById('rezultati-pretrage')?.scrollIntoView();};
  return <>
    <section className="kartica kartica-tijelo tockovi">
      <div className="traka"><h1>Točkovi</h1><button className="dugme obrub podijeli-tockove" onClick={podijeli} aria-label="Podijeli" title="Podijeli">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/>
          <path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/>
        </svg>
      </button></div>
      <nav aria-label="Kategorije točkova">{Object.entries(vrste).map(([x,n])=>
        <Link key={x} aria-current={k===x?'page':undefined} to={put(x)}>{n}</Link>)}</nav>
      {k!=='gume' && <>
        <div className="mjere izbor-vozila">
          <Izbor naziv="Marka vozila" prazno="Sve marke" vrijednost={marka} izbor={marke}
            promijeni={proizvodjac=>izmijeni({proizvodjac,vozilo:'',raspored:'',centar:''})}/>
          <Izbor naziv="Model i generacija" disabled={!marka} prazno={marka?'Svi modeli':'Prvo izaberi marku'} vrijednost={f.vozilo} izbor={modeli} promijeni={vozilo=>izmijeni({vozilo})}/>
        </div>
        {marka && <div className="info">
          {v ? <><b>{v.raspored}</b> · Centralna rupa <b>{v.centar} mm</b></> : 'Mjere za bar jedan model izabrane marke.'}
          <div>Prije montaže provjerite i promjer, širinu, ET, nosivost i prostor za kočnice.</div>
        </div>}
      </>}
      <form onSubmit={e=>{e.preventDefault();document.getElementById('rezultati-pretrage')?.scrollIntoView();}}>
        <div className="mjere">{polja.map(x=><Izbor key={x} naziv={oznake[x]} vrijednost={f[x]}
          izbor={[...(opcije?.polja[x]||[])].sort(poredak)} promijeni={v=>izmijeni({[x]:v})}/>)}</div>
        <div className="traka"><button className="dugme">Traži</button><Link to={put(k)}>Poništi sve</Link></div>
      </form>
    </section>
    <section id="rezultati-pretrage">
      <div className="traka"><strong aria-live="polite">{data && 'Rezultati ('+data.ukupno+')'}</strong>
        <select aria-label="Redoslijed" value={f.sort||''} className="unos" style={{width:'auto'}} onChange={e=>izmijeni({sort:e.target.value})}>
          <option value="">Najnovije</option><option value="jeftino">Najniža cijena</option><option value="skupo">Najviša cijena</option>
        </select>
      </div>
      {greska ? <p role="alert">{greska}</p> : !data ? <Ucitavanje/> : !data.dijelovi.length ?
        <div className="kartica kartica-tijelo">Nema oglasa za ovaj izbor. <Link to="/trazim">Tražim dio →</Link></div> :
        <div ref={mreza} onClickCapture={zapamti({kljuc,data})}>{grupe.map((naslov,i)=>{
          const redovi=data.dijelovi.filter(d=>d.rang===i);
          return redovi.length ? <section key={i}>{naslov && <h2>{naslov}</h2>}
            <div className="mreza-dijelova">{redovi.map(d=><DioKartica key={d.id} d={d}/>)}</div></section> : null;
        })}</div>}
      {data?.strana_ukupno>1 && <div className="traka">
        <button className="dugme obrub" disabled={data.strana===1} onClick={()=>stranica(data.strana-1)}>← Nazad</button>
        {data.strana} / {data.strana_ukupno}
        <button className="dugme obrub" disabled={data.strana>=data.strana_ukupno} onClick={()=>stranica(data.strana+1)}>Dalje →</button>
      </div>}
    </section>
  </>;
}
