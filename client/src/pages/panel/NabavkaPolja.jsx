import {useState} from 'react';
import {api} from '../../api.js';
import {prikaz} from './obracun.mjs';

export const novac=n=>prikaz(n,'KM');
export const put='/nabavka';
export const stanje=['Ispravan i neoštećen','Može manje oštećenje','Može za popravku'];
export const uslovi={pojedinacno:'Pojedinačno',popust:'Popust na komplet',komplet:'Samo komplet'};
export const datum=x=>new Date(x).toLocaleString('bs-BA',{dateStyle:'short',timeStyle:'short'});
export const posalji=(url,tijelo,metoda='POST')=>api(put+url,{metoda,tijelo});

export function Slika({src,naziv}){
  const [velika,set]=useState(false);
  return src?<button type="button" className={'pn-slika'+(velika?' velika':'')} onClick={()=>set(!velika)}
    aria-label={(velika?'Smanji ':'Povećaj ')+naziv}><img loading="lazy" src={src} alt={naziv}/></button>:null;
}

export function Foto({value,set}){
  const [radi,R]=useState(false);
  async function ucitaj(e){
    const f=e.target.files?.[0];
    e.target.value='';
    if(!f)return;
    R(true);
    try{
      const img=await createImageBitmap(f);
      const c=document.createElement('canvas');
      const skala=Math.min(1,960/Math.max(img.width,img.height));
      c.width=img.width*skala;c.height=img.height*skala;
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      img.close();
      for(const kvalitet of [.8,.6,.4,.25]){
        const data=c.toDataURL('image/jpeg',kvalitet);
        if(data.length<=220000){set(data);return;}
      }
      throw new Error();
    }catch{alert('Fotografiju nije moguće dodati. Izaberite manju sliku.');}
    finally{R(false);}
  }
  return <div className="rad-red">
    {value?<><Slika src={value} naziv="fotografiju"/><button className="dugme malo obrub" onClick={()=>set(null)}>Ukloni sliku</button></>:
    <label className="dugme malo obrub pn-foto">{radi?'Učitavanje…':'+ Fotografija'}<input disabled={radi} type="file" accept="image/*" onChange={ucitaj}/></label>}
  </div>;
}

export function Artikal({s}){
  return s.id?<a className="pn-art" href={'/dio/'+s.id} target="_blank" rel="noopener noreferrer">
    {s.slika&&<img loading="lazy" src={s.slika} alt={s.naziv}/>}
    <span><strong>{s.naziv} ↗</strong><small>{s.sifra||s.interna_sifra||'#'+s.id} {s.oem&&' · OEM '+s.oem}</small></span>
  </a>:<div><Slika src={s.slika} naziv={s.naziv}/><small>Ručna ponuda</small></div>;
}
