import Pin from './Pin.jsx';
import {useState,useEffect} from 'react';
import {api} from '../../api.js';
import {Link} from 'react-router-dom';

export default function Smjena(){
  const [lista,L]=useState([]),[greska,G]=useState('');
  const [pin,P]=useState(''),[radi,R]=useState(false);
  const poziv=location.hash.slice(1);
  useEffect(()=>{if(!poziv)api('/tim/smjena').then(L).catch(e=>G(e.message));},[]);
  async function prijava(e){
    e.preventDefault();
    if(radi)return;
    const tijelo=Object.fromEntries(new FormData(e.target));
    R(true);G('');
    try{
      await api('/tim/'+(poziv?'prihvati':'pin'),{metoda:'POST',tijelo:{...tijelo,poziv}});
      location.replace(poziv?'/prijava':'/panel');
    }catch(e){P('');R(false);G(e.message);}
  }
  return <form className="kartica kartica-tijelo" style={{display:'grid',gap:14,maxWidth:420,margin:'24px auto'}} onSubmit={prijava}>
    <h2>{poziv?'Aktiviraj nalog radnika':'Prijava radnika'}</h2>
    {poziv?<><label>Email<input className="unos" type="email" name="email" required/></label>
      <label>Nova lozinka · najmanje 10 znakova<input className="unos" name="lozinka" type="password" minLength={10} maxLength={72} required autoComplete="new-password"/></label></>:
      lista.length?<><select className="unos" name="id" disabled={radi} onChange={()=>{P('');G('');}} aria-label="Radnik">{lista.map(r=><option key={r.id} value={r.id}>{r.ime} · {r.uloga}</option>)}</select>
      <Pin vrijednost={pin} promijeni={P} disabled={radi}/></>:
      <p>Za PIN prijavu vlasnik prvo treba odobriti ovaj uređaj u tabu Radnici.</p>}
    {greska&&<div className="greska">{greska}</div>}
    {(poziv||lista.length>0)&&<button className="dugme" disabled={radi||(!poziv&&pin.length!==4)}>{poziv?'Sačuvaj i idi na prijavu':'Prijavi se'}</button>}
    <Link to="/prijava">Prijava emailom</Link>
  </form>;
}
