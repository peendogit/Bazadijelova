import {useState} from 'react';
import Lozinka from '../../components/Lozinka.jsx';
import './pin.css';

export default function Pin({vrijednost,promijeni,vlasnik=false,postoji=false,disabled=false}){
  const [otvorena,otvori]=useState(!vlasnik);
  const polje={
    name:'pin',value:vrijednost,disabled,required:!vlasnik,
    inputMode:otvorena?'none':'numeric',pattern:'[0-9]{4}',maxLength:4,
    autoComplete:'off',onChange:e=>promijeni(e.target.value.replace(/[^0-9]/g,''))
  };
  function unesi(t){
    if(t==='C')promijeni('');
    else if(t==='⌫')promijeni(vrijednost.slice(0,-1));
    else if(vrijednost.length<4)promijeni(vrijednost+t);
  }
  return <div className="tim-pin">
    {vlasnik?<Lozinka {...polje} oznaka="PIN za zajednički uređaj"
      placeholder={postoji?'Prazno zadržava stari PIN':'4 cifre, opciono'}/>:
      <input {...polje} className="unos pin-prijava" type="password" placeholder="PIN"
        autoFocus aria-label="PIN radnika"/>}
    <button type="button" className="pin-izbor" aria-expanded={otvorena}
      onClick={()=>otvori(!otvorena)}>{otvorena?'Sakrij tastaturu':'Prikaži brojčanu tastaturu'}</button>
    {otvorena&&<div className="pin-tipke" role="group" aria-label="Brojčana tastatura">
      {['1','2','3','4','5','6','7','8','9','C','0','⌫'].map(t=>
        <button key={t} type="button" disabled={disabled}
          aria-label={t==='C'?'Obriši sve':t==='⌫'?'Obriši posljednju cifru':t}
          onMouseDown={e=>e.preventDefault()} onClick={()=>unesi(t)}>{t}</button>)}
    </div>}
  </div>;
}
