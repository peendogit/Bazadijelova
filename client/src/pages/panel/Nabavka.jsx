import {usePamtim} from '../../pamcenje.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, KURS_EUR } from '../../api.js';
import { useApp } from '../../store.jsx';
import { Ponuda } from './IzborPopravke.jsx';
import { centi, prikaz } from './obracun.mjs';

function Pitanja({red,podaci,osvjezi}) {
  const [radi,set]=useState(false);
  const [poruka,javi]=useState('');
  const redovi=podaci.primaoci.map(o=>[o.id,o]).sort((a,b)=>b[1].izbor.length-a[1].izbor.length);
  const zaSlanje=redovi.filter(([id])=>!podaci.upiti.some(u=>u.otpad_id===id && u.status==='novi'));
  async function posalji() {
    if(!confirm('Poslati privatne upite za odgovarajuće stavke sljedećim otpadima?\n'+zaSlanje.map(([,o])=>o.naziv).join(', '))) return;
    set(true);
    let n=0;
    try {
      for(const [otpad_id,o] of zaSlanje) {
        await api('/upiti',{metoda:'POST',tijelo:{popravka:red.id,verzija:red.verzija,otpad_id,izbor:o.izbor}});
        n++;
      }
      javi('Poslano upita: '+n);
    } catch(e) {javi('Poslano '+n+' od '+zaSlanje.length+'. '+e.message);}
    finally {await osvjezi();set(false);}
  }
  return <div className="nalog-kartica">
    <b>Otpadi i odgovori</b>
    {redovi.map(([id,o])=><div key={id} className="nar-red"><span>{o.naziv}</span><b>{o.izbor.length} / {podaci.liste.length} stavki</b></div>)}
    {!!redovi.length && <>
      <small>Svaki otpad dobija samo opis vozila, svoj dio liste i kontakt servisa. Preskačemo otpade koji još nisu odgovorili.</small>
      <button className="dugme" disabled={radi||!zaSlanje.length} onClick={posalji}>
        {radi?'Slanje…':'Pošalji upit svim pronađenim otpadima ('+zaSlanje.length+')'}</button>
    </>}
    {poruka && <p role="status">{poruka}</p>}
    <button disabled={radi} className="dugme obrub" onClick={osvjezi}>Osvježi ponude i odgovore</button>
    {podaci.upiti.map(u=><details key={u.id}>
      <summary>{u.naziv} · {u.odgovor|| (u.status==='novi'?'Čeka odgovor':'Zatvoreno')}</summary>
      <small style={{whiteSpace:'pre-line'}}>{u.poruka}</small>
    </details>)}
  </div>;
}

function Poredjenje({red,podaci,prenesi,radi}) {
  const {najbolja,zajedno,liste}=podaci;
  const {korpa,dodajUKorpu,postavke}=useApp();
  const p=red.podaci;
  const faktor=p.valuta==='EUR'?1/KURS_EUR:p.valuta==='RSD'?postavke.kurs_rsd_eur/KURS_EUR:1;
  const novac=n=>prikaz(Math.round(n*faktor),p.valuta);
  const [izbor,postavi]=usePamtim('poredjenje.'+red.id+'.'+red.verzija+'.izbor',najbolja?.ids||[]);
  const [postarina,iznos]=useState(null);
  const [greska,g]=useState('');
  const jedinice=p.stavke.flatMap((s,i)=>Array.from({length:Math.min(s.kom,101)},()=>i));
  const odabrani=jedinice.map((i,j)=>liste[i].find(d=>d.id===izbor[j]));
  const spremno=odabrani.every(d=>d?.cijena_km>0) && new Set(izbor).size===jedinice.length && jedinice.length<=100;
  const aktivan=[najbolja,zajedno].find(plan=>plan && plan.ids.every((id,i)=>izbor[i]===id));
  useEffect(()=>{
    iznos(null);
    if(!spremno || aktivan) return;
    const c=new AbortController();
    api('/postarina',{metoda:'POST',tijelo:{stavke:izbor},signal:c.signal}).then(rows=>{
      if(rows.length===new Set(odabrani.map(d=>d.otpad_id)).size && rows.every(r=>r.opcije[0]?.cijena_km!=null))
        iznos({izbor,ukupno:rows.reduce((z,r)=>z+centi(r.opcije[0].cijena_km),0)});
    }).catch(()=>{});
    return ()=>c.abort();
  },[izbor,spremno,aktivan]);
  const dostava=aktivan?.postarina ?? (postarina?.izbor===izbor?postarina.ukupno:null);
  const zbir=odabrani.reduce((z,d)=>z+centi(d?.cijena_km),0);
  function uKorpu() {
    const novi=odabrani.filter(d=>!korpa.some(k=>k.id===d.id));
    if(korpa.length+novi.length>200) return g('Nema mjesta u korpi.');
    novi.forEach(dodajUKorpu);
  }
  function preuzmi() {
    let j=0;
    const stavke=p.stavke.flatMap(s=>{
      const cijene=odabrani.slice(j,j+s.kom).map(d=>(Math.round(centi(d.cijena_km)*faktor)/100).toFixed(2));
      j+=s.kom;
      if(new Set(cijene).size===1) return [{...s,cijena:cijene[0]}];
      return cijene.map(cijena=>({...s,kom:1,cijena}));
    });
    if((p.dostava||p.stavke.some(s=>s.cijena)) && !confirm('Zamijeniti postojeće nabavne cijene i dostavu izabranom ponudom?')) return;
    prenesi({...p,stavke,dostava:(Math.round(dostava*faktor)/100).toFixed(2)});
  }
  let poz=0;
  return <>
    <small>Prijedlozi po vozilu i nazivu. Provjerite OEM, stranu i stanje prije kupovine.</small>
    {p.stavke.map((s,i)=>{
      const l=liste[i], pocetak=poz;
      poz+=s.kom;
      const d=odabrani[pocetak]||l[0];
      return <details className="nalog-kartica" key={i}>
        <summary>{s.kom} × {s.naziv} · {l[0]?.broj||0} oglasa
          <div className="nar-red"><b>{l[0]?.cijena_km>0?'od '+novac(centi(l[0].cijena_km)):l.length?'Na upit':'Bez rezultata'}</b>
          {d?.slika && <img loading="lazy" src={d.slika} alt="" width="64" height="48" style={{objectFit:'cover'}}/>}</div>
          {odabrani[pocetak] && <small>Odabrano · {odabrani.slice(pocetak,poz).map(x=>x?.otpad||'—').join(', ')}</small>}
        </summary>
        <Ponuda vozilo={p.vozilo} naziv={s.naziv}/>
        {l.map(x=><div key={x.id} className="rad-ponuda">
          <Link to={'/dio/'+x.id}>
            {x.slika && <img loading="lazy" alt="" width="62" height="46" style={{objectFit:'cover'}} src={x.slika}/>}
            <div>{x.naziv} · {x.otpad}</div>{x.oem && <small>OEM {x.oem}</small>}
          </Link>
          <b>{x.cijena_km>0?novac(centi(x.cijena_km)):'Na upit'}</b>
          {x.cijena_km>0 && jedinice.length<=100 && <button className="dugme obrub malo" disabled={izbor.includes(x.id)}
            onClick={()=>{
              const novo=[...izbor];
              const prvi=jedinice.findIndex((k,j)=>k===i && !novo[j]);
              novo[prvi<0?pocetak:prvi]=x.id;
              postavi(novo);
            }}>{izbor.includes(x.id)?'Odabrano':'Izaberi'}</button>}
        </div>)}
      </details>;
    })}
    <b>Poređenje sa dostavom</b>
    {izbor.length>0 && !spremno && <button className="dugme obrub" onClick={()=>postavi([])}>Poništi izbor</button>}
    {podaci.ograniceno && <small>Prikazan je ograničen izbor oglasa i kombinacija. Moguće su i povoljnije ponude.</small>}
    {[najbolja,zajedno].map((plan,i)=>plan && <button key={i} className="rad-plan" aria-pressed={plan===aktivan}
      onClick={()=>postavi(plan.ids)}>
      <strong>{i?'Jedan otpad':plan.broj===1?'Najpovoljnije · jedan otpad':'Najpovoljnije među upoređenim'} · {novac(plan.ukupno)}</strong>
      <div>Dijelovi {novac(plan.ukupno-plan.postarina)} + dostava {novac(plan.postarina)}</div>
      <small>Broj pošiljki: {plan.broj}</small>
    </button>).filter((_,i)=>!i||najbolja?.broj!==1)}
    {najbolja && zajedno && zajedno.ukupno>najbolja.ukupno && <b>Ušteda {novac(zajedno.ukupno-najbolja.ukupno)}</b>}
    {!najbolja && <small>Nema kompletne kombinacije s poznatim cijenama i dostavom. Za poređenje je podržano do 100 komada.</small>}
    {spremno && <div className="nalog-kartica">
      <b>Vaš izbor</b>
      {odabrani.map(d=><Link key={d.id} to={'/dio/'+d.id}>{d.naziv} · {d.otpad} · {novac(centi(d.cijena_km))}</Link>)}
      <strong>{dostava==null?'Dostava nije potvrđena':'Ukupno sa dostavom '+novac(zbir+dostava)}</strong>
      {!aktivan && <button className="dugme obrub" onClick={()=>postavi([])}>Poništi izbor</button>}
      <button className="dugme" disabled={radi||dostava==null} onClick={preuzmi}>Prenesi cijene i dostavu u popravku</button>
      {odabrani.every(d=>korpa.some(k=>k.id===d.id))?<Link to="/korpa">Otvori korpu</Link>:
        <button className="dugme obrub" onClick={uKorpu}>Dodaj sve u korpu</button>}
      {greska && <small>{greska}</small>}
    </div>}
  </>;
}

export default function Nabavka({red,nazad,prenesi,radi}) {
  const [podaci,set]=useState(null);
  const [greska,g]=useState('');
  const [rev,osvjezeno]=useState(0);
  async function osvjezi() {
    g('');
    try {set(await api('/servis/radionica/popravke/'+red.id+'/ponude?verzija='+red.verzija));osvjezeno(n=>n+1);}
    catch(e){g(e.message);}
  }
  useEffect(()=>{osvjezi();},[red.id,red.verzija]);
  return <>
    <button className="dugme obrub" disabled={radi} onClick={nazad}>← Nazad na popravke</button>
    <strong>{red.podaci.vozilo}</strong>
    {greska && <p role="alert">{greska}</p>}
    {podaci ? <>
      <Poredjenje key={rev} red={red} podaci={podaci} prenesi={prenesi} radi={radi}/>
      <Pitanja red={red} podaci={podaci} osvjezi={osvjezi}/>
    </> : !greska && <p>Tražim ponude…</p>}
  </>;
}
