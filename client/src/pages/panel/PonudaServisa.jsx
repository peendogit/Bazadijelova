import { prikaziDatum } from '../../datum.mjs';
import { useState } from 'react';
import { useApp } from '../../store.jsx';
import { obracun, prikaz } from './obracun.mjs';

export default function PonudaServisa({red}) {
  const {korisnik:k}=useApp();
  const kljuc='bd-logo-servisa-'+k.id;
  const [logo,setLogo]=useState(()=>{try{return localStorage.getItem(kljuc)||'';}catch{return '';}});
  const [radi,set]=useState(false);
  const [greska,g]=useState('');
  const [pdf,spremi]=useState(null);
  const p=red.podaci;
  const {stavke,rad,ostalo,dostava,ukupno}=obracun(p);
  const novac=n=>prikaz(n,p.valuta);
  const nema=stavke.some(s=>!s.poznato);
  const redovi=stavke.map(s=>[s.naziv,s.kom,s.poznato?novac(s.iznos):'Na upit']);
  for(const [opis,n] of [['Dostava',dostava],['Rad',rad],['Ostali troškovi',ostalo]])
    if(n) redovi.push([opis,'',novac(n)]);
  const naziv=k.servis.naziv;
  const kontakt=[k.servis.adresa,k.servis.grad,k.servis.telefon].filter(Boolean).join(' · ');
  const vozilo=p.vozilo+(p.km?' · '+p.km+' km':'');
  const datum=prikaziDatum(Date.now());
  const tekst=[naziv,kontakt,'Ponuda za popravku · '+datum,vozilo,
    ...redovi.map(([n,b,c])=>(b?b+' × ':'')+n+' · '+c),'Ukupno '+novac(ukupno)].join('\n');

  function promijeniLogo(v) {
    spremi(null);
    setLogo(v);
    try { localStorage.setItem(kljuc,v); } catch { g('Logo važi samo za ovu ponudu.'); }
  }
  async function ucitaj(f) {
    if(!f) return;
    if(!['image/png','image/jpeg'].includes(f.type)||f.size>3000000) return g('Izaberite PNG ili JPG do 3 MB.');
    try {
      const img=await createImageBitmap(f);
      const platno=document.createElement('canvas');
      const skala=Math.min(1,400/img.width,240/img.height);
      platno.width=Math.max(1,img.width*skala);
      platno.height=Math.max(1,img.height*skala);
      platno.getContext('2d').drawImage(img,0,0,platno.width,platno.height);
      img.close();
      promijeniLogo(platno.toDataURL());
    } catch { g('Slika se ne može učitati.'); }
  }
  async function napravi() {
    set(true);g('');
    try {
      const {dokument}=await import('./dokument.js');
      const blob=await dokument({naziv,kontakt,vozilo,datum,redovi,ukupno:novac(ukupno),logo});
      const fajl=new File([blob],'Ponuda.pdf',{type:'application/pdf'});
      spremi(fajl);
      const a=document.createElement('a');
      a.href=URL.createObjectURL(fajl);a.download=fajl.name;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    } catch {g('Izrada PDF-a nije uspjela. Pokušajte ponovo.');}
    finally {set(false);}
  }
  async function dijeli() {
    try {
      if(pdf && navigator.canShare?.({files:[pdf]})) await navigator.share({files:[pdf]});
      else if(navigator.share) await navigator.share({text:tekst});
      else {await navigator.clipboard.writeText(tekst);g('Tekst ponude je kopiran.');}
    } catch(e) {if(e.name!=='AbortError') g('Dijeljenje nije dostupno. Preuzmite PDF.');}
  }
  return <details>
    <summary>Ponuda za mušteriju</summary>
    <div className="nalog-kartica">
      {logo && <img src={logo} alt="Logo servisa" style={{maxWidth:120,maxHeight:70}}/>}
      <b>{naziv}</b><small>{kontakt}</small>
      <strong>{vozilo}</strong>
      {redovi.map(([n,b,c],i)=><div className="nar-red" key={i}><span>{b?b+' × ':''}{n}</span><b>{c}</b></div>)}
      {nema ? <p>Za slanje unesite cijene svih dijelova ili prenesite odabranu kombinaciju.</p> :
        <strong>Ukupno {novac(ukupno)}</strong>}
      <label>Logo na ovom uređaju<input disabled={radi} type="file" accept="image/png,image/jpeg" onChange={e=>ucitaj(e.target.files[0])}/></label>
      {logo && <button disabled={radi} className="dugme obrub" onClick={()=>promijeniLogo('')}>Ukloni logo</button>}
      <div className="rad-red">
        <button className="dugme" disabled={radi||nema} onClick={napravi}>{radi?'Priprema…':'Preuzmi PDF'}</button>
        <button className="dugme obrub" disabled={radi||nema} onClick={dijeli}>
          {pdf && navigator.canShare?.({files:[pdf]})?'Podijeli PDF':navigator.share?'Podijeli tekst':'Kopiraj tekst'}</button>
      </div>
      {!nema && <small>Viber ili WhatsApp izaberite u meniju dijeljenja ili priložite preuzeti PDF.</small>}
      {greska && <p role="status">{greska}</p>}
    </div>
  </details>;
}
