import {createContext,useContext,useLayoutEffect,useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';

export const Memorija=createContext(null);

// Samo stanje prikaza i unos korisnika. Bez PIN-ova, lozinki ili trajnog upisa.
// Podaci servera se opet učitavaju, a nacrti ponuda su vezani za verziju.
export function usePamtim(polje,pocetno){
  const m=useContext(Memorija);
  const {key}=useLocation();
  function ucitaj(){
    const zapis=m.get(key);
    const vrijednost=zapis?.has(polje)?zapis.get(polje):
      typeof pocetno==='function'?pocetno():pocetno;
    return {m,key,polje,vrijednost};
  }
  const [stanje,postavi]=useState(ucitaj);
  if(stanje.key!==key||stanje.polje!==polje||stanje.m!==m)postavi(ucitaj());
  useLayoutEffect(()=>{
    const zapis=m.get(key)||new Map();
    zapis.set(polje,stanje.vrijednost);
    m.delete(key);
    m.set(key,zapis);
    if(m.size>20)m.delete(m.keys().next().value);
  },[m,key,polje,stanje]);
  function promijeni(novo){
    postavi(s=>{
      if(s.key!==key||s.polje!==polje||s.m!==m)return s;
      const vrijednost=typeof novo==='function'?novo(s.vrijednost):novo;
      return Object.is(s.vrijednost,vrijednost)?s:{...s,vrijednost};
    });
  }
  return [stanje.vrijednost,promijeni];
}

// U istoriju ide samo oznaka koraka. Obrazac i podaci kupca ostaju u memoriji prijave.
const koraci=new WeakMap();
let sljedeci=0;
export function useKorak(ime){
  const m=useContext(Memorija);
  const {pathname,search,hash,state}=useLocation();
  const idi=useNavigate();
  const kljuc=state?.korak;
  const korak=koraci.get(m)?.get(kljuc);
  const trenutni=korak?.ime===ime?korak.podaci:null;
  function otvori(podaci,replace=false){
    const lista=koraci.get(m)||new Map();
    koraci.set(m,lista);
    if(replace)lista.delete(kljuc);
    const broj=++sljedeci;
    lista.set(broj,{ime,podaci});
    if(lista.size>20)lista.delete(lista.keys().next().value);
    idi({pathname,search,hash},{state:{korak:broj},replace});
  }
  function zatvori(){
    if(!trenutni)return;
    koraci.get(m).delete(kljuc);
    idi(-1);
  }
  return [trenutni,otvori,zatvori];
}
