import {createContext,useContext,useEffect,useState} from 'react';
import {api} from '../../api.js';
const Pisanje=createContext([]);
export function Aktivnost({children,ukljuceno}){
  const [lista,L]=useState([]);
  useEffect(()=>{
    if(!ukljuceno)return;
    let aktivan=true;
    async function provjeri(){
      if(document.hidden)return;
      try{const r=await api('/tim/pisem');if(aktivan)L(r);}catch{if(aktivan)L([]);}
    }
    provjeri();
    const t=setInterval(provjeri,5000);
    return ()=>{aktivan=false;clearInterval(t);};
  },[ukljuceno]);
  return <Pisanje.Provider value={lista}>{children}</Pisanje.Provider>;
}
export function Pise({vrsta,broj}){
  const red=useContext(Pisanje).find(r=>r.vrsta===vrsta&&r.broj===broj);
  return red?<div className="info" role="status">{red.ime} odgovara…</div>:null;
}
