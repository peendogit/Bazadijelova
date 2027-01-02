import { prikaziDatum } from '../../datum.mjs';
import {Suspense,useState} from 'react';
import {createPortal} from 'react-dom';
import {Modal,Ucitavanje} from '../../components/Zajednicko.jsx';
import {lijeno} from '../../lijeno.js';
import {api} from '../../api.js';
import {prikaz} from './obracun.mjs';

export const novac=n=>prikaz(n,'KM');
export const put='/nabavka';
export const stanje=['Ispravan i neoštećen','Može manje oštećenje','Može za popravku'];
export const uslovi={pojedinacno:'Pojedinačno',popust:'Popust na komplet',komplet:'Samo komplet'};
export const datum=x=>prikaziDatum(x,true);
export const posalji=(url,tijelo,metoda='POST')=>api(put+url,{metoda,tijelo});

export function Slika({src,naziv}){
  const [velika,set]=useState(false);
  return src?<button type="button" className={'pn-slika'+(velika?' velika':'')} onClick={()=>set(!velika)}
    aria-label={(velika?'Smanji ':'Povećaj ')+naziv}><img loading="lazy" src={src} alt={naziv}/></button>:null;
}

export function Foto({value,set,obrada}){
  const [radi,R]=useState(false);
  async function ucitaj(e){
    const f=e.target.files?.[0];
    e.target.value='';
    if(!f)return;
    R(true);obrada?.(n=>n+1);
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
    finally{R(false);obrada?.(n=>n-1);}
  }
  return <div className="rad-red">
    {value?<><Slika src={value} naziv="fotografiju"/><button className="dugme malo obrub" onClick={()=>set(null)}>Ukloni sliku</button></>:
    radi?<small role="status">Obrada fotografije…</small>:<>
      <label className="dugme malo obrub pn-foto">Slikaj
        <input type="file" accept="image/*" capture="environment" onChange={ucitaj}/>
      </label>
      <label className="dugme malo obrub pn-foto">Izaberi iz galerije
        <input type="file" accept="image/*" onChange={ucitaj}/>
      </label>
    </>}
  </div>;
}

const Dio=lijeno('Dio',()=>import('../Dio.jsx'));

// Oglas je privremeni sloj. Modal već koristi istoriju za sistemsko dugme Nazad.
export function Artikal({s}){
  const [otvoren,otvori]=useState(false);
  const nazad=()=>otvori(false);
  if(!s.id)return <div><Slika src={s.slika} naziv={s.naziv}/><small>Ručna ponuda</small></div>;
  return <>
    <a className="pn-art" href={'/dio/'+s.id} onClick={e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
      e.preventDefault();
      otvori(true);
    }}>
      {s.slika&&<img loading="lazy" src={s.slika} alt={s.naziv}/>}
      <span><strong>{s.naziv} ›</strong>
        {s.generacija&&<small>{s.generacija} {s.od_god&&'('+s.od_god+'–'+(s.do_god||'')+')'}</small>}
        {s.isti_oem?<small><b>Isti OEM</b></small>:s.srodna&&<small><b>Druga izvedba · provjerite dio</b></small>}<small>{s.sifra||s.interna_sifra||'#'+s.id} {s.oem&&' · OEM '+s.oem}</small></span>
    </a>
    {otvoren&&createPortal(<div className="pn-pregled">
      <Modal naslov={<button className="dugme malo obrub" onClick={nazad}>← Nazad na ponudu</button>} onZatvori={nazad}>
        <Suspense fallback={<Ucitavanje/>}><Dio artikal={s.id} nazad={nazad}/></Suspense>
      </Modal>
    </div>,document.body)}
  </>;
}
