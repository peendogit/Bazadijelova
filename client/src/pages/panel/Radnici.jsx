import {useKorak,usePamtim} from '../../pamcenje.js';
import Pin from './Pin.jsx';
import {useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {api} from '../../api.js';
import {useApp} from '../../store.jsx';
import {prikaziDatum} from '../../datum.mjs';
import Potpis from '../../components/Potpis.jsx';
import './tim.css';

const prava={upiti:'Upiti',nabavka:'Nabavke i poruke',zahtjevi:'Tražim dio',narudzbe:'Narudžbe i slanje',odluke:'Potvrda i odbijanje narudžbi',zaliha:'Pregled zalihe',raspored:'Raspoređivanje poslova'};
const uloge={Prodaja:Object.keys(prava).filter(x=>x!=='raspored'),Magacin:['narudzbe','zaliha'],Voditelj:Object.keys(prava)};
const novi={ime:'',uloga:'Prodaja',prava:uloge.Prodaja};
const post=(put,tijelo)=>api('/tim'+put,{metoda:'POST',tijelo});
function Izbor({lista,izaberi,izuzmi,vrsta,vrijednost}){
  return <select aria-label="Radnik" className="unos" value={vrijednost||''} onChange={e=>izaberi(+e.target.value)}>
    <option value="">Bez zaduženja</option>
    {lista.filter(r=>r.aktivan&&r.id!==izuzmi&&(!vrsta||r.prava.includes(vrsta))).map(r=><option key={r.id} value={r.id}>{r.ime}</option>)}
  </select>;
}
function Forma({red,zatvori,snimi}){
  const [r,R]=useState({...red,pin:''});
  async function foto(f){
    if(!f)return;
    try{
      const img=await createImageBitmap(f),c=document.createElement('canvas'),d=Math.min(img.width,img.height);
      c.width=c.height=120;
      c.getContext('2d').drawImage(img,(img.width-d)/2,(img.height-d)/2,d,d,0,0,120,120);
      img.close();
      R(s=>({...s,foto:c.toDataURL('image/jpeg',.78)}));
    }catch{alert('Slika nije dostupna.');}
  }
  return <form className="kartica" onSubmit={e=>{e.preventDefault();snimi(r);}}>
    <h3>{r.id?'Uredi radnika':'Novi radnik'}</h3>
    <div className="tim-mreza">
      <label>Ime za prikaz<input className="unos" required maxLength={60} value={r.ime} onChange={e=>R({...r,ime:e.target.value})}/></label>
      <label>Uloga<select className="unos" value={r.uloga} onChange={e=>R({...r,uloga:e.target.value,prava:uloge[e.target.value]})}>
        {Object.keys(uloge).map(u=><option key={u}>{u}</option>)}</select></label>
      <label>Telefon<input className="unos" type="tel" placeholder="Podrazumijevano broj otpada" value={r.telefon||''} onChange={e=>R({...r,telefon:e.target.value})}/></label>
      <Pin vlasnik postoji={red.pin} vrijednost={r.pin} promijeni={pin=>R({...r,pin})}/>
      <label>Fotografija<input type="file" accept="image/*" onChange={e=>foto(e.target.files[0])}/></label>
    </div>
    {r.foto&&<div className="tim-red"><img src={r.foto} width="48" alt="Profil"/><button type="button" className="dugme obrub malo" onClick={()=>R({...r,foto:null})}>Ukloni sliku</button></div>}
    <b>Ovlaštenja</b>
    <small>{{Prodaja:'Prodaja odgovara na upite, šalje ponude i obrađuje narudžbe.',Magacin:'Magacin pregleda zalihu i šalje potvrđene narudžbe.',Voditelj:'Voditelj ima prava prodaje i može raspoređivati poslove.'}[r.uloga]} Prava ispod možete prilagoditi.</small>
    <div className="tim-red">{Object.entries(prava).map(([p,n])=><label key={p} className="tim-pravo">
      <input type="checkbox" checked={r.prava.includes(p)} onChange={e=>R({...r,prava:e.target.checked?[...r.prava,p]:r.prava.filter(x=>x!==p)})}/>{n}</label>)}</div>
    <small>Izmjena podataka odjavljuje radnika sa svih uređaja. Pozivnicu za email možete kopirati nakon čuvanja.</small>
    <div className="tim-red"><button className="dugme">Sačuvaj radnika</button><button type="button" className="dugme obrub" onClick={zatvori}>Odustani</button></div>
  </form>;
}
function Zaliha(){
  const [q,Q]=usePamtim('Radnici.q',''),[lista,L]=useState([]);
  useEffect(()=>{
    const c=new AbortController();
    const t=setTimeout(()=>api('/tim/zaliha?q='+encodeURIComponent(q),{signal:c.signal}).then(L).catch(()=>{}),300);
    return ()=>{clearTimeout(t);c.abort();};
  },[q]);
  return <section className="kartica">
    <input className="unos" type="search" placeholder="Naziv, šifra ili OEM" value={q} onChange={e=>Q(e.target.value)}/>
    {lista.slice(0,30).map(s=><Link data-povratak={s.id} key={s.id} to={'/dio/'+s.id}>{s.naziv} · {s.kolicina} kom. <small>{s.sifra} {s.oem}</small></Link>)}
    {lista.length>30&&<small>Prvih 30 artikala. Suzite pretragu.</small>}
    {!lista.length&&<small>Nema artikala.</small>}
  </section>;
}
function Statistika({radnik}){
  const [period,P]=usePamtim('Radnici.period','mjesec'),[lista,L]=useState([]);
  useEffect(()=>{api('/tim/statistika?period='+period).then(L).catch(e=>alert(e.message));},[period]);
  return <><div className="tim-red">{['dan','sedmica','mjesec'].map(p=><button className={'dugme malo '+(period===p?'':'obrub')} key={p} onClick={()=>P(p)}>{{dan:'Danas',sedmica:'Ova sedmica',mjesec:'Ovaj mjesec'}[p]}</button>)}</div>
    <small>Promet i prodaje obuhvataju poslane i završene narudžbe kreirane u periodu, bez dostave. Kod podijeljene narudžbe svakome se računa samo njegova roba.</small>
    <div className="tim-mreza">{lista.map(r=><section className="kartica" key={r.id}>
      <h3>{r.ime}</h3>
      {!radnik&&<b className="tim-promet">{r.promet} KM</b>}
      <div>Odgovori {r.upiti} · Ponude {r.ponude} · Poruke {r.poruke}</div>
      <div>Prosječan odgovor {r.minuta==null?'—':r.minuta+' min'}</div>
      <div>Obrađene narudžbe {r.obradjeno} · Prodaje {r.prodaje}</div>
      <small>Uspješnost {+r.prilike?Math.round(100*r.uspjesne/r.prilike)+'%':'—'} · ponude za cijenu i nabavke koje su dovele do slanja</small>
    </section>)}</div></>;
}
function Dnevnik({lista}){
  const [redovi,L]=useState([]),[filter,F]=usePamtim('Radnici.filter','');
  const polja=new URLSearchParams(filter);
  useEffect(()=>{api('/tim/dnevnik?'+filter).then(L).catch(e=>alert(e.message));},[filter]);
  return <section className="kartica">
    <form className="tim-red" onSubmit={e=>{e.preventDefault();F(new URLSearchParams(new FormData(e.target)).toString());}}>
      <select key={lista.length} defaultValue={polja.get('radnik')||''} name="radnik" className="unos" aria-label="Radnik"><option value="">Svi radnici</option>{lista.map(r=><option key={r.id} value={r.id}>{r.ime}</option>)}</select>
      <input type="date" className="unos" defaultValue={polja.get('datum')||''} name="datum"  aria-label="Datum"/>
      <select defaultValue={polja.get('akcija')||''} name="akcija"  className="unos" aria-label="Aktivnost"><option value="">Sve aktivnosti</option>{['Odgovor','Poruka','Ponuda','Obrada','Deaktivacija','Preraspodjela'].map(n=><option key={n}>{n}</option>)}</select>
      <input defaultValue={polja.get('trazi')||''} name="trazi"  className="unos" placeholder="Artikal ili broj"/><button className="dugme">Pronađi</button>
    </form>
    {!redovi.length&&<small>Nema aktivnosti za prikaz.</small>}
    {redovi.map(r=><div className="tim-zadatak" key={r.id}>
      <small>{prikaziDatum(r.vrijeme,true)} · {r.ime||'Vlasnik'}</small>
      <b>{r.akcija} · {prava[r.vrsta]||'Radnici'} #{r.broj}</b> {r.opis}
    </div>)}
    {redovi.length===50&&<button className="dugme obrub" onClick={()=>F(filter.split('&prije=')[0]+'&prije='+redovi.at(-1).id)}>Starije aktivnosti</button>}
  </section>;
}
export default function Radnici(){
  const {korisnik:k}=useApp(),radnik=k.radnik;
  const raspored=!radnik||k.prava.includes('raspored');
  const [params,postavi]=useSearchParams();
  const tabovi=radnik?['Moji poslovi','Svi poslovi','Moj učinak']:['Radnici','Svi poslovi','Statistika','Dnevnik'];
  if(k.prava?.includes('zaliha'))tabovi.push('Zaliha');
  const tab=tabovi.find(x=>x===params.get('prikaz'))||tabovi[0];
  const od=Number(params.get('od'))||0;
  const O=n=>postavi({prikaz:tab,od:n});
  const [lista,L]=useState([]);
  const [korak,otvori,vrati]=useKorak('radnici');
  const {forma,iskljuci}=korak||{};
  const [poslovi,P]=useState([]),[promjena,V]=useState(0),[poruka,A]=useState('');
  const [kome,K]=useState(0);
  useEffect(()=>{
    let traje=true;
    async function osvjezi(){
      if(document.hidden)return;
      try{
        if(!radnik){const r=await api('/tim');if(traje)L(r);}
        else if(raspored){const r=await api('/tim/izbor');if(traje)L(r);}
        if(tab.endsWith('poslovi')){
          const s=await api('/tim/poslovi?od='+od+(tab==='Moji poslovi'?'&moji=1':''));
          if(traje)P(s);
        }
      }catch(e){if(traje)A(e.message);}
    }
    osvjezi();
    const t=setInterval(osvjezi,15000);
    return ()=>{traje=false;clearInterval(t);};
  },[tab,od,promjena,radnik]);
  async function uradi(put,data,gotovo){
    try{const r=await post(put,data);A('Sačuvano.');V(x=>x+1);if(gotovo)await gotovo(r);}
    catch(e){A(e.message);}
  }
  function poziv(id){
    uradi('/poziv',{id},async r=>{
      const link=location.origin+'/smjena#'+r.poziv;
      try{await navigator.clipboard.writeText(link);A('Pozivnica je kopirana. Važi 24 sata. Pošaljite je samo ovom radniku.');}
      catch{prompt('Kopirajte privatnu pozivnicu',link);}
    });
  }
  return <div className="tim">

    <div className="tim-red">{tabovi.map(n=><button className={'dugme malo '+(n===tab?'':'obrub')} key={n} onClick={()=>{if(n!==tab){P([]);A('');postavi({prikaz:n});}}}>{n}</button>)}
      {radnik&&<button className="dugme obrub malo" onClick={()=>uradi('/telegram',{},r=>location.assign(r.url))}>Poveži Telegram</button>}</div>
    {poruka&&<div className="info" role="status">{poruka}</div>}
    {tab==='Radnici'&&<>
      {!forma&&!iskljuci&&<div className="tim-red"><button className="dugme" onClick={()=>otvori({forma:novi})}>+ Dodaj radnika</button>
        {!lista.length&&<small>Bez dodatnih radnika prijava ostaje kao do sada.</small>}</div>}
      {forma&&<Forma red={forma} zatvori={vrati} snimi={r=>uradi('',r,vrati)}/>}
      {iskljuci&&<section className="kartica">
        <h3>Deaktiviraj · {iskljuci.ime}</h3><span>Kome prenijeti poslove? Bez zaduženja poslovi ostaju vlasniku.</span>
        <Izbor lista={lista} izaberi={K} vrijednost={kome} izuzmi={iskljuci.id}/>
        <div className="tim-red"><button  className="dugme" onClick={()=>uradi('/prenesi',{iskljuci:iskljuci.id,kome},vrati)}>Prenesi i odjavi sa svih uređaja</button>
        <button className="dugme obrub" onClick={vrati}>Odustani</button></div>
      </section>}
      {!forma&&!iskljuci&&<div className="tim-mreza">{lista.map(r=><section className="kartica" key={r.id}>
        <Potpis osoba={r}/>
        <small className={r.aktivan&&r.online?'tim-online':''}>{!r.aktivan?'Deaktiviran':r.online?'Na mreži':r.zadnje?'Aktivan '+prikaziDatum(r.zadnje,true):'Još nije prijavljen'}</small>
        {r.aktivan&&<><small>{r.email||'Bez emaila'} {r.pin&&' · PIN aktivan'}</small>
          <div>Upiti {r.upiti} · Nabavke {r.nabavka} · Narudžbe {r.narudzbe}</div>
          <div className="tim-red"><button className="dugme malo" onClick={()=>otvori({forma:r})}>Uredi</button>
          <button className="dugme obrub malo" onClick={()=>poziv(r.id)}>Kopiraj pozivnicu</button>
          <button className="dugme obrub malo" onClick={()=>{K(0);otvori({iskljuci:r});}}>Deaktiviraj</button></div></>}
      </section>)}</div>}
      {!!lista.length&&<details className="kartica"><summary>Zajednički računari · PIN</summary>
        <form className="tim-red" onSubmit={e=>{e.preventDefault();uradi('/vrijeme',{minuta:e.target.minuta.value});}}>
          Zaključaj nakon <input type="number" className="unos" name="minuta" min={1} max={480} defaultValue={lista[0].zakljucavanje}/> minuta
          <button className="dugme malo">Sačuvaj</button></form>
        <div className="tim-red"><button className="dugme" onClick={()=>confirm('Odjaviti vlasnika i dozvoliti prijavu PIN-om na ovom uređaju 30 dana?')&&uradi('/uredjaj',{},()=>location.replace('/smjena'))}>Odobri uređaj i odjavi me</button>
        <button className="dugme obrub" onClick={()=>confirm('Ukinuti PIN pristup na svim uređajima?')&&uradi('/uredjaj',{ukini:true})}>Ukini sve uređaje</button></div>
      </details>}
    </>}
    {tab.endsWith('poslovi')&&<section className="kartica">
      {!poslovi.length&&<p>Nema otvorenih poslova u ovom prikazu.</p>}
      {poslovi.map(p=><div className="tim-red tim-zadatak" key={p.vrsta+p.broj}>
        <Link data-povratak={p.vrsta+p.broj} to={'/panel/'+p.vrsta+'?'+(p.vrsta==='nabavka'?'zahtjev':'broj')+'='+p.broj}>
          <small>{prava[p.vrsta]} #{p.broj}</small><b>{p.naziv}</b>
          <small>{p.pise?p.pise+' odgovara':p.ime||'Bez zaduženja'}</small></Link>
        {raspored&&<Izbor lista={lista} vrijednost={p.radnik} vrsta={p.vrsta} izaberi={kome=>uradi('/prenesi',{kome,vrsta:p.vrsta,broj:p.broj})}/>}
      </div>)}
      <div className="tim-red">{od>0&&<button className="dugme" onClick={()=>O(od-60)}>Prethodno</button>}{poslovi.length===60&&<button className="dugme" onClick={()=>O(od+60)}>Dalje</button>}</div>
    </section>}
    {tab==='Zaliha'&&<Zaliha/>}
    {tab==='Dnevnik'&&<Dnevnik lista={lista}/>}
    {(tab==='Statistika'||tab==='Moj učinak')&&<Statistika radnik={radnik}/>}
  </div>;
}
