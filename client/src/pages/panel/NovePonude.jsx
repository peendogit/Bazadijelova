import {useEffect,useState} from 'react';
import {api} from '../../api.js';

// Samo na drugim tabovima panela. Ne preuzimaj spiskove i fotografije.
export default function NovePonude(){
  const [broj,set]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    function osvjezi(){
      if(document.hidden)return;
      api('/nabavka/novosti',{signal:c.signal}).then(r=>set(r.broj)).catch(()=>{});
    }
    osvjezi();
    const timer=setInterval(osvjezi,60000);
    return ()=>{clearInterval(timer);c.abort();};
  },[]);
  return broj?' ('+broj+')':null;
}
