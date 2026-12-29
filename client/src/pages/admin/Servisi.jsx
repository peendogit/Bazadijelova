import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import AdminProfil from '../../components/AdminProfil.jsx';

export default function Servisi() {
  const [profil,uredi]=useState(null);
  const [lista,L]=useState([]);
  const [greska,E]=useState('');
  const ucitaj=()=>api('/admin/servisi').then(L).catch(e=>E(e.message));
  useEffect(()=>{ucitaj();},[]);
  async function provjeri(k,provjera){
    if(!confirm((provjera==='odobren'?'Odobriti ':'Odbiti pristup za ')+k.servis.naziv+'?')) return;
    try {
      await api('/admin/servisi/'+k.id,{metoda:'PUT',tijelo:{servis:k.servis,jib:k.servis.jib,provjera}});
      E('');ucitaj();
    } catch(e){E(e.message);}
  }
  return <section className="nadzor">
    {profil && <AdminProfil zapis={profil} api={api} osvjezi={ucitaj} zatvori={()=>uredi(null)}/>}
    <div className="nar-red"><h2>Servisi ({lista.length})</h2>
      <button className="dugme malo" onClick={()=>uredi({})}>+ Dodaj servis</button><button className="dugme obrub" onClick={ucitaj}>Osvježi</button></div>
    {greska && <p className="greska">{greska}</p>}
    {lista.map(k=><article key={k.id} className="kartica kartica-tijelo">
      <div className="traka"><h3>{k.servis.naziv}</h3><b>{{ceka:'Čeka provjeru',odobren:'Odobren',odbijen:'Odbijen'}[k.provjera]}</b></div>
      <b>JIB / PIB {k.servis.jib}</b><p>{k.servis.adresa}, {k.servis.postanski_broj} {k.servis.grad}<br/>{k.servis.ime} · {k.servis.telefon}<br/>{k.email}</p>
      <div className="akcije"><button className="dugme obrub" onClick={()=>uredi(k)}>Uredi profil</button>{k.provjera!=='odobren' && <button className="dugme" onClick={()=>provjeri(k,'odobren')}>Odobri</button>}
        {k.provjera!=='odbijen' && <button className="dugme obrub" onClick={()=>provjeri(k,'odbijen')}>{k.provjera==='odobren'?'Ukini pristup':'Odbij'}</button>}</div>
    </article>)}
  </section>;
}
