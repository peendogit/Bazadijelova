import {usePamtim} from '../../pamcenje.js';
import Potpis from '../../components/Potpis.jsx';
import {useLocation} from 'react-router-dom';
import {Poruke} from '../../components/PorukeNabavke.jsx';
import {useContext,useRef,useEffect,useState} from 'react';
import {api} from '../../api.js';
import {Slika,Foto,datum,put,posalji} from './NabavkaPolja.jsx';

export default function Razgovor({z,t,prodavac=false}){
  const [otvoren,O]=usePamtim('poruke.'+z.id+'.'+t.otpad+'.otvoren',false),[lista,L]=useState([]),[tekst,T]=usePamtim('poruke.'+z.id+'.'+t.otpad+'.tekst',''),[slika,S]=usePamtim('poruke.'+z.id+'.'+t.otpad+'.slika',null);
  const [stavka,I]=usePamtim('poruke.'+z.id+'.'+t.otpad+'.stavka',''),[kontakt,K]=useState(t.kontakt),[radi,R]=useState(false),[greska,E]=useState('');
  const {lista:obavijesti,osvjezi}=useContext(Poruke);
  const nova=obavijesti?.find(x=>x.zahtjev===z.id&&x.otpad===t.otpad)?.id;
  const novo=obavijesti?nova:(prodavac?t.novo_otpad:t.novo_servis);
  const {search,key}=useLocation();
  const zadnja=useRef(null),skok=useRef(false);
  const [starije,D]=useState(false);
  const url='/'+z.id+'/'+t.otpad;
  async function ucitaj(prije){
    try{
      const rows=await api(put+url+'/poruke'+(prije?'?prije='+prije:''));
      if(prije||!lista.length)D(rows.length===20);
      L(old=>[...new Map([...old,...rows].map(m=>[m.id,m])).values()].sort((a,b)=>a.id-b.id));
    }catch(e){E(e.message);}
  }
  useEffect(()=>{
    const p=new URLSearchParams(search);
    if(+p.get('zahtjev')===z.id&&+p.get('razgovor')===t.otpad){
      skok.current=true;O(true);
    }
  },[key,z.id,t.otpad]);
  useEffect(()=>{if(otvoren)ucitaj();},[otvoren,nova,key]);
  const cilj=nova||lista.at(-1)?.id;
  useEffect(()=>{
    if(!otvoren||!zadnja.current)return;
    if(skok.current){
      zadnja.current.scrollIntoView({block:'center'});
      skok.current=false;
    }
    if(!nova)return;
    let timer;
    const observer=new IntersectionObserver(([red])=>{
      clearTimeout(timer);
      if(red.isIntersecting&&!document.hidden){
        timer=setTimeout(()=>{
          if(document.hidden)return;
          posalji(url+'/procitano',{id:nova}).then(osvjezi).catch(e=>E(e.message));
        },1500);
      }
    });
    observer.observe(zadnja.current);
    return ()=>{clearTimeout(timer);observer.disconnect();};
  },[otvoren,lista,nova,key,url,osvjezi,obavijesti]);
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
      {starije&&<button className="dugme obrub malo" onClick={()=>ucitaj(lista[0].id)}>Starije poruke</button>}
      {lista.map(m=><div key={m.id} ref={m.id===cilj?zadnja:null} className={m.prodavac===prodavac?'info':'pn-stavka'}>
        <small>{m.id===nova&&<b>Nova poruka · </b>}{m.prodavac?t.naziv:z.servis} · {datum(m.vrijeme)} · {z.stavke[m.stavka]?.naziv}</small>
        <Potpis osoba={m.potpis} telefon={t.centrala}/>{m.tekst}<Slika src={m.slika} naziv="poruku"/>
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
