import {usePamtim} from '../../pamcenje.js';
import Potpis from '../../components/Potpis.jsx';
import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Artikal,Slika,novac,datum,posalji,uslovi} from './NabavkaPolja.jsx';
import {obracunPonude,zbirPonuda,predlozi} from '../../../../pametna.mjs';
import Razgovor from './RazgovorNabavke.jsx';

const opis=s=>s?[s.sifra||s.id&&'#'+s.id||'Ručno',s.naziv,novac(s.cijena),s.opis].filter(Boolean).join(' · '):'Nema';
function Razlike({prije,sada,z}){
  const promjene=[];
  sada.stavke.forEach((s,i)=>{
    const p=prije.stavke[i];
    if(opis(p)!==opis(s)||p?.id!==s?.id||p?.slika!==s?.slika||p?.foto!==s?.foto)
      promjene.push(z.stavke[i].naziv+' · '+(opis(p)===opis(s)?'Promijenjen artikal ili fotografija':opis(p)+' → '+opis(s)));
  });
  for(const [k,n] of [['dostava','Dostava'],['popust','Popust']])
    if(prije[k]!==sada[k])promjene.push(n+' · '+novac(prije[k])+' → '+novac(sada[k]));
  if(prije.uslov!==sada.uslov)promjene.push(uslovi[prije.uslov]+' → '+uslovi[sada.uslov]);
  return <div className="info"><strong>Izmjene od posljednjeg pregleda</strong>
    {promjene.map((x,i)=><div key={i}>{x}</div>)}{!promjene.length&&'Ponuda je vraćena na ranije uslove.'}</div>;
}

export default function Poredjenje({z,osvjezi,ponovi}){
  const verzije='izbor.'+z.id+'.'+z.razgovori.map(t=>[t.otpad,t.verzija,t.narudzba].join(':')).join(',')+'.';
  const [otvorene,O]=usePamtim(verzije+'otvorene',[]),[izbor,I]=usePamtim(verzije+'izbor',z.stavke.map(()=>null));
  const [greska,E]=useState(''),[radi,R]=useState(false),[racun,A]=useState(null);
  const zauzeto=new Set(z.razgovori.flatMap(t=>t.izabrano));
  const ponude=z.razgovori.filter(t=>t.ponuda&&!t.narudzba&&new Date(t.vrijedi_do)>Date.now());
  const zbir=zbirPonuda(ponude,izbor);

  const pregledano=t=>t.vidio===t.verzija||otvorene.includes(t.otpad);
  async function otvori(t){
    E('');
    try{
      if(!pregledano(t))await posalji('/'+z.id+'/'+t.otpad+'/vidjeno',{verzija:t.verzija});
      O(old=>Array.from(new Set([...old,t.otpad])));
    }catch(e){E(e.message);}
  }
  function odaberi(t,i){
    const novi=[...izbor],sve=i==null||t.ponuda.uslov==='komplet';
    const indeksi=sve?t.ponuda.stavke.flatMap((s,j)=>s&&!s.nedostupan&&!zauzeto.has(j)?[j]:[]):[i];
    const brisi=indeksi.every(j=>novi[j]===t.otpad);
    for(const j of indeksi){
      const ranije=ponude.find(p=>p.otpad===novi[j]);
      if(ranije&&ranije!==t&&ranije.ponuda.uslov==='komplet')
        novi.forEach((x,k)=>{if(x===ranije.otpad)novi[k]=null;});
      novi[j]=brisi?null:t.otpad;
    }
    I(novi);A(null);E('');
  }
  async function potvrdi(naruci){
    if(naruci&&!confirm('Naručiti odabrane dijelove za '+novac(zbir.ukupno)+' sa dostavom na adresu servisa?'))return;
    R(true);E('');
    try{
      const odabir=izbor.flatMap((otpad,i)=>otpad?[{otpad,i,verzija:ponude.find(t=>t.otpad===otpad).verzija}]:[]);
      const r=await posalji('/'+z.id+'/izbor',{izbor:odabir,ukupno:zbir.ukupno,naruci});
      if(naruci)await osvjezi('Narudžbe · '+r.narudzbe.map(n=>'#'+n).join(', '));
      else A(r.predracun);
    }catch(e){E(e.message);}finally{R(false);}
  }
  const sviProcitani=ponude.every(pregledano);
  const nedostaje=z.stavke.filter((_,i)=>!zauzeto.has(i)&&!izbor[i]);
  const prodano=ponude.some(t=>t.ponuda.stavke.some((s,i)=>!zauzeto.has(i)&&s?.nedostupan));
  return <>
    <div className="pn-red"><h3>Ponude ({z.razgovori.filter(t=>t.ponuda).length})</h3>
      {!!nedostaje.length&&<button className="dugme malo obrub" onClick={()=>ponovi(nedostaje)}>Ponovi za preostale ({nedostaje.length})</button>}
    </div>
    {greska&&<div role="alert" className="greska">{greska}</div>}
    {z.razgovori.map(t=>{
      const p=t.ponuda;
      const otvorena=otvorene.includes(t.otpad);
      const indeksi=p?.stavke.flatMap((s,i)=>s?[i]:[])||[];
      const iznos=p&&obracunPonude(p,indeksi);
      const blok=t.narudzba||new Date(t.vrijedi_do)<=Date.now()||!t.dostupan||p?.uslov==='komplet'&&indeksi.some(i=>zauzeto.has(i)||p.stavke[i].nedostupan);
      return <div className="pn-box" key={t.otpad}>
        <div className="pn-red"><strong>{t.naziv}</strong><small>{t.grad}</small></div><Potpis osoba={t.potpis} telefon={t.centrala}/>
        {!p?<small>Čeka se ponuda</small>:<>
          {!pregledano(t)&&<b className="pn-oznaka">{t.vidio?'Izmijenjena ponuda':'Nova ponuda'}</b>}
          <div className="pn-red"><span>{indeksi.length}/{z.stavke.length} · {uslovi[p.uslov]}</span><b>{novac(iznos.ukupno)}</b></div>
          <small>Sa dostavom · v{t.verzija} · {datum(t.vrijeme)}</small><small>Važi do {datum(t.vrijedi_do)}</small>
          {t.narudzba&&<Link to="/moj-nalog?tab=narudzbe">Narudžba #{t.narudzba}</Link>}
          {!otvorena?<button className="dugme" onClick={()=>otvori(t)}>Pregledaj ponudu</button>:<>
            {t.prethodna&&<Razlike prije={t.prethodna} sada={p} z={z}/>}
            {p.stavke.map((s,i)=><div key={i} className="pn-stavka">
              <div className="pn-red"><strong>{z.stavke[i].naziv}</strong><b>{s?novac(s.cijena):'Nema'}</b></div>
              {s&&<><Artikal s={s}/><Slika src={s.foto} naziv={s.naziv}/>{s.opis}
                {zauzeto.has(i)?<small>Naručeno</small>:s.nedostupan?<div className="greska">Nedostupno
                  {ponude.filter(v=>v.ponuda.stavke[i]&&!v.ponuda.stavke[i].nedostupan).map(v=>
                    <div key={v.otpad}>Zamjena · {v.naziv} · {novac(v.ponuda.stavke[i].cijena)}</div>)}
                </div>:
                  !blok&&p.uslov!=='komplet'&&<label className="pn-check"><input type="checkbox" checked={izbor[i]===t.otpad} onChange={()=>odaberi(t,i)}/> Izaberi dio</label>}
              </>}
            </div>)}
            <small>Dostava {novac(p.dostava)} {p.popust>0&&' · Popust na komplet '+novac(p.popust)}</small>
            {!blok&&<button className="dugme obrub" onClick={()=>odaberi(t,null)}>
              {izbor.includes(t.otpad)&&indeksi.every(i=>izbor[i]===t.otpad||zauzeto.has(i)||p.stavke[i].nedostupan)?'Ukloni izbor':'Izaberi sve dostupne'}</button>}
          </>}
        </>}
        <Razgovor z={z} t={t}/>
      </div>;
    })}
    {ponude.length>0&&<div className="pn-box">
      {sviProcitani?<button className="dugme obrub" onClick={()=>{
        const x=predlozi(ponude,z.stavke,zauzeto);
        if(x){I(x.izbor);A(null);E('');}else E('Nema dostupne kombinacije.');
      }}>{prodano?'Predloži zamjenu i preračunaj':'Predloži kombinaciju s dostavom'}</button>:<small>Za prijedlog kombinacije pregledajte sve ponude.</small>}
      {zbir?.grupe.map(g=><div key={g.stavke[0].i} className="pn-stavka">
        <strong>{g.naziv} · {novac(g.ukupno)}</strong>
        {g.stavke.map(s=><span key={s.i}>{s.naziv} · {novac(s.cijena)}</span>)}
        <small>Popust −{novac(g.popust)} · Dostava {novac(g.dostava)}</small>
      </div>)}
      {!!zbir?.ukupno&&<>
        <strong>Ukupno ({izbor.filter(Boolean).length}/{z.stavke.length}) · {novac(zbir.ukupno)}</strong>
        <button className="dugme" disabled={radi} onClick={()=>potvrdi(true)}>Naruči odmah</button>
        {racun?<Link to="/moj-nalog?tab=popravke">Sačuvan predračun #{racun} · Popravke →</Link>:
          <button className="dugme obrub" disabled={radi} onClick={()=>potvrdi(false)}>Dodaj u predračun</button>}
        <small>Predračun ne rezerviše dijelove. Narudžba zaključava ponudu tog otpada.</small>
      </>}
      {greska&&<div className="greska">{greska}</div>}
    </div>}
  </>;
}
