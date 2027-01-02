import {createContext,useCallback,useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../api.js';

export const Poruke=createContext({});
export default function PorukeNabavke({korisnik,children}){
  const prodavac=korisnik?.uloga==='otpad';
  const nalog=(!korisnik?.radnik||korisnik.prava.includes('nabavka'))&&korisnik?.provjera==='odobren'&&(prodavac||korisnik.uloga==='kupac')?korisnik.id:null;
  const [podaci,set]=useState({}),[broj,povecaj]=useState(0);
  const osvjezi=useCallback(()=>povecaj(n=>n+1),[]);
  useEffect(()=>{
    if(!nalog)return;
    let timer,aktivan=true;
    async function provjeri(){
      if(document.hidden)return;
      try{
        const lista=await api('/nabavka/neprocitano');
        if(aktivan)set({nalog,lista});
      }catch(e){
        if(aktivan&&[401,403].includes(e.status))set({});
      }finally{
        if(aktivan)timer=setTimeout(provjeri,7000);
      }
    }
    provjeri();
    document.addEventListener('visibilitychange',osvjezi);
    return ()=>{aktivan=false;clearTimeout(timer);document.removeEventListener('visibilitychange',osvjezi);};
  },[nalog,broj,osvjezi]);
  const lista=podaci.nalog===nalog?podaci.lista:null;
  const prva=lista?.[0];
  const put=prodavac?'/panel/nabavka?':'/moj-nalog?tab=nabavka&';
  return <Poruke.Provider value={{lista,osvjezi}}>
    {children}
    <div role="status" aria-live="polite">
      {prva&&<Link className="dugme nova-poruka" to={put+'zahtjev='+prva.zahtjev+'&razgovor='+prva.otpad}>
        <strong>Nova poruka · {prva.posiljalac}</strong>
        <small>Nabavka #{prva.zahtjev} {lista.length>1&&' · Još '+(lista.length-1)} · Otvori razgovor →</small>
      </Link>}
    </div>
  </Poruke.Provider>;
}
