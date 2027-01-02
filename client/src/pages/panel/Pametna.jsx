import Potpis from '../../components/Potpis.jsx';
import {Pise} from './Pisanje.jsx';
import {useState,useEffect} from 'react';
import {useKorak} from '../../pamcenje.js';
import {useLocation,useSearchParams,useNavigate} from 'react-router-dom';
import {api} from '../../api.js';
import {Slika,put,datum,stanje,posalji} from './NabavkaPolja.jsx';
import NoviZahtjev from './NoviZahtjev.jsx';
import Odgovor from './OdgovorNabavke.jsx';
import Poredjenje from './Poredjenje.jsx';
import Razgovor from './RazgovorNabavke.jsx';
import './radionica.css';
import './pametna.css';

function izPopravke(red){
  if(!red)return null;
  return {vozilo:red.podaci.vozilo,popravka:red.id,
    stavke:red.podaci.stavke.flatMap(s=>Array.from({length:Math.min(s.kom,21)},()=>({naziv:s.naziv,stanje:0})))};
}
export default function Pametna({prodavac=false}){
  const [params,postavi]=useSearchParams();
  const id=Number(params.get('zahtjev'))||0;
  const {state}=useLocation();
  const [obrazac,N,odustani]=useKorak('zahtjev');
  const idiNazad=useNavigate();
  const novi=prodavac?null:obrazac||izPopravke(state?.popravka);
  const prije=id?0:Number(params.get('prije'))||0;
  function P(n){
    postavi({...(!prodavac&&{tab:'nabavka'}),...(n&&{prije:n})});
  }
  const [lista,L]=useState([]),[z,Z]=useState(null),[greska,E]=useState('');
  const [info,A]=useState(''),[verzija,V]=useState(0);
  const [radi,R]=useState(true);
  const [promjena,F]=useState(''),[telegram,T]=useState('');
  useEffect(()=>{
    F('');
    if(novi)return;
    let traje=false;
    const timer=setInterval(async()=>{
      if(document.hidden||traje)return;
      traje=true;
      try{
        if(!id){
          L(await api(put+(prije?'?prije='+prije:'')));
        }else if(z?.id===id){
          const nova=await api(put+'/'+id+'/stanje');
          for(const r of nova){
            const t=z.razgovori.find(x=>x.otpad===r.otpad);
            if(!t)continue;
            if(t.verzija!==r.verzija){F(t.vidio||t.verzija?'Izmijenjena ponuda':'Nova ponuda');break;}
            if(t.kontakt!==r.kontakt||t.narudzba!==r.narudzba)F('Zahtjev je ažuriran');
          }
        }
      }catch{ /* Ručno osvježavanje prikazuje grešku. */ }
      finally{traje=false;}
    },30000);
    return ()=>clearInterval(timer);
  },[id,z,novi,prije,prodavac]);
  function idi(n){
    if(!n&&obrazac)return odustani();
    if(!n&&state?.izListe)return idiNazad(-1);
    Z(null);A('');E('');V(v=>v+1);
    postavi({...(!prodavac&&{tab:'nabavka'}),...(n&&{zahtjev:n})},{replace:!!novi||!n,state:n&&!novi?{izListe:true}:null});
  }
  function osvjezi(msg=''){A(msg);V(v=>v+1);}
  useEffect(()=>{
    if(novi)return;
    const c=new AbortController();
    R(true);E('');
    api(put+(id?'/'+id:prije?'?prije='+prije:''),{signal:c.signal}).then(data=>{
      if(!c.signal.aborted){if(id)Z(data);else L(data);}
    }).catch(e=>{if(!c.signal.aborted)E(e.message);}).finally(()=>{if(!c.signal.aborted)R(false);});
    return ()=>c.abort();
  },[id,verzija,novi,prije]);
  const t=z?.razgovori[0];
  return <div className="pn">
    <div className="pn-red">
      {id||novi?<button className="dugme malo obrub" onClick={()=>idi(0)}>← Zahtjevi</button>:<h2>Pametna nabavka</h2>}
      {!novi&&<button className="dugme malo obrub" disabled={radi} onClick={()=>osvjezi()}>Osvježi</button>}
    </div>
    {promjena&&<div role="status" className="info">{promjena} · Osvježite za pregled.</div>}
    {greska&&<div className="greska">{greska}</div>}
    {info&&<div role="status" className="info">{info}</div>}
    {novi?<NoviZahtjev izvor={novi} otvori={idi}/>:radi?<p>Učitavanje…</p>:!id?<>
      {!prodavac&&<button className="dugme" onClick={()=>N({})}>+ Novi zahtjev</button>}
      {!prodavac&&(telegram?<a href={telegram} target="_blank" rel="noopener noreferrer">Otvori Telegram · link važi 10 minuta ↗</a>:
        <button className="dugme malo obrub" onClick={()=>posalji('/telegram',{}).then(x=>T(x.url)).catch(e=>E(e.message))}>Poveži Telegram za obavještenja</button>)}
      {!lista.length&&<p>Još nema zahtjeva.</p>}
      {lista.slice(0,30).map(x=><button className="pn-box pn-link" data-povratak={x.id} key={x.id} onClick={()=>idi(x.id)}>
        <div className="pn-red"><strong>#{x.id} · {x.vozilo}</strong><b>›</b></div>
        {prodavac&&<b>{x.naziv}</b>}
        <small>Dijelova ({x.dijelova}) · Ponuda ({x.ponuda}) · {new Date(x.rok)<Date.now()?'Istekao rok':'Do '+datum(x.rok)}</small>
        {!prodavac&&x.izmjena&&<b className="pn-oznaka">Izmijenjena ponuda</b>}
        {!prodavac&&x.nova&&<b className="pn-oznaka">Nova ponuda</b>}
        {x.poruka&&<b className="pn-oznaka">{prodavac&&!x.ponuda?'Novi zahtjev ili poruka':'Nova poruka'}</b>}
      </button>)}
      <div className="rad-red">
        {!!prije&&<button className="dugme obrub" onClick={()=>P(0)}>Najnoviji</button>}
        {lista.length>30&&<button className="dugme obrub" onClick={()=>P(lista[29].id)}>Stariji zahtjevi</button>}
      </div>
    </>:z?.id===id&&<>
      <div className="pn-box">
        <small>Zahtjev #{z.id} · {new Date(z.rok)<Date.now()?'Rok istekao':'Do '+datum(z.rok)}</small>
        <h2>{z.vozilo}</h2>
        <Slika src={z.slika} naziv="vozilo"/>
        {prodavac?<><b>{z.servis} · {z.grad}</b><Pise vrsta="nabavka" broj={z.id}/><Potpis osoba={t.potpis}/>
          {z.telefon&&<a href={'tel:'+z.telefon}>{z.telefon}</a>}
          {t.narudzba&&<b>Narudžba #{t.narudzba}</b>}
          <div data-posao="nabavka" data-broj={z.id}><Razgovor z={z} t={t} prodavac/></div>
        </>:<details><summary>Traženi dijelovi ({z.stavke.length})</summary>
          {z.stavke.map((s,i)=><div className="pn-stavka" key={i}>{s.naziv} · {stanje[s.stanje]}<Slika src={s.slika} naziv={s.naziv}/></div>)}
        </details>}
      </div>
      {prodavac?<div data-posao="nabavka" data-broj={z.id}><Odgovor z={z} t={t} osvjezi={osvjezi}/></div>:<Poredjenje z={z} osvjezi={osvjezi}
        ponovi={stavke=>N({...z,stavke:stavke.length?stavke:z.stavke})}/>}
    </>}
  </div>;
}
