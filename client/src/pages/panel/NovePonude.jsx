import {Link} from 'react-router-dom';
import {prikaziDatum} from '../../datum.mjs';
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

export function PregledNabavki(){
  const [lista,set]=useState(null);
  useEffect(()=>{
    const c=new AbortController();
    api('/nabavka',{signal:c.signal}).then(rows=>set(rows.slice(0,3)))
      .catch(()=>{if(!c.signal.aborted)set(false);});
    return ()=>c.abort();
  },[]);
  return <section className="kartica kartica-tijelo pregled-nabavki">
    <div className="traka">
      <h2>Nabavke</h2>
      <Link className="dugme malo" to="/panel/nabavka">Sve nabavke →</Link>
    </div>
    {lista===null?<small>Učitavanje zahtjeva…</small>:lista===false?<small>Zahtjevi trenutno nisu dostupni.</small>:
      !lista.length?<small>Još nema zahtjeva servisa.</small>:
      lista.map(x=><Link className="pregled-zahtjev" key={x.id} to={'/panel/nabavka?zahtjev='+x.id}>
        <span><strong>{x.vozilo}</strong> · {x.naziv}
          <small>Dijelova ({x.dijelova}) · {new Date(x.rok)<=Date.now()?'Rok istekao':'Do'} {prikaziDatum(x.rok,true)}</small>
        </span>
        <b>{x.poruka?'Novo':x.ponuda?'Ponuda poslana':'Otvori'} ›</b>
      </Link>)}
  </section>;
}
