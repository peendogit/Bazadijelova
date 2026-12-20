import useListanje from './useListanje.js';
import { useRef, useState, useEffect } from 'react';

function Pregled({ src, naziv, ugao, pomjeri, zatvori }) {
  const [zum, postavi] = useState({ k: 1, x: 0, y: 0 });
  const dodiri = useRef(new Map()).current;
  const start = useRef(null);
  const tap = useRef(null);
  const okvir = useRef();
  const slika = useRef();
  const [dim, setDim] = useState({});
  const rot = ugao % 2 !== 0;

  function prilagodi() {
    const { clientWidth: w, clientHeight: h } = okvir.current;
    const { naturalWidth: a, naturalHeight: b } = slika.current;
    if (!a || !b) return;
    const f = Math.min((rot ? h : w)/a, (rot ? w : h)/b);
    setDim({ width: a*f, height: b*f });
    postavi({ k: 1, x: 0, y: 0 });
  }
  function promjena(faktor, cx, cy, dx = 0, dy = 0) {
    if (!dim.width) return;
    const r = okvir.current.getBoundingClientRect();
    postavi(({k,x,y}) => {
      const novi = Math.max(1, Math.min(4, k*faktor));
      function osa(v, c, d, pocetak, duzina, velicina) {
        const granica = Math.max(0, (velicina*novi - duzina)/2);
        const cilj = v + d + ((c ?? (pocetak + duzina/2)) - pocetak - duzina/2 - v)*(1-novi/k);
        return Math.max(-granica, Math.min(granica, cilj));
      }
      return { k: novi, x: osa(x,cx,dx,r.left,r.width,rot ? dim.height : dim.width),
        y: osa(y,cy,dy,r.top,r.height,rot ? dim.width : dim.height) };
    });
  }
  function pocni(e) {
    if (e.button !== 0 || dodiri.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dodiri.set(e.pointerId, [e.clientX,e.clientY]);
    start.current = dodiri.size === 1 ? [e.clientX,e.clientY] : null;
    if (!start.current) tap.current = null;
  }
  function vuci(e) {
    if (!dodiri.has(e.pointerId)) return;
    const [a,b] = dodiri.get(e.pointerId);
    const x = e.clientX, y = e.clientY;
    dodiri.set(e.pointerId,[x,y]);
    if (dodiri.size === 1) return promjena(1,x,y,x-a,y-b);
    const [u,v] = [...dodiri].find(([id]) => id !== e.pointerId)[1];
    promjena(Math.hypot(x-u,y-v)/Math.max(1,Math.hypot(a-u,b-v)),(a+u)/2,(b+v)/2,(x-a)/2,(y-b)/2);
  }
  function pusti(e) {
    if (!dodiri.delete(e.pointerId) || !start.current) return;
    const x = e.clientX, y = e.clientY;
    const dx = x-start.current[0], dy = y-start.current[1];
    start.current = null;
    if (Math.hypot(dx,dy) < 10) {
      const t = tap.current;
      if (t && e.timeStamp-t.vrijeme < 320 && Math.hypot(x-t.x,y-t.y)<40) {
        promjena(zum.k > 1 ? 1/zum.k : 2.5,x,y);
        tap.current = null;
      } else tap.current = {x,y,vrijeme:e.timeStamp};
    } else if (zum.k === 1) {
      if (Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)) pomjeri(dx<0 ? 1 : -1);
      else if (dy>90 && dy>Math.abs(dx)) zatvori();
    }
  }
  useEffect(() => {
    const observer = new ResizeObserver(prilagodi);
    observer.observe(okvir.current);
    return () => observer.disconnect();
  }, []);
  return <>
    <div className="foto-okvir" ref={okvir} onPointerDown={pocni} onPointerMove={vuci} onPointerUp={pusti}
      onPointerCancel={e => { dodiri.delete(e.pointerId); start.current = null; }}
      onWheel={e => promjena(e.deltaY < 0 ? 1.2 : 1/1.2,e.clientX,e.clientY)}>
      <img src={src} ref={slika} alt={naziv} draggable={false} onLoad={prilagodi}
        style={{...dim,transform:`translate(${zum.x}px,${zum.y}px) rotate(${ugao*90}deg) scale(${zum.k})`}} />
    </div>
    <div className="foto-zum">
      <button aria-label="Umanji" disabled={zum.k<=1} onClick={()=>promjena(1/1.5)}>−</button>
      <button aria-label="Vrati veličinu" onClick={()=>promjena(1/zum.k)}>{Math.round(zum.k*100)}%</button>
      <button aria-label="Uvećaj" disabled={zum.k>=4} onClick={()=>promjena(1.5)}>+</button>
    </div>
  </>;
}

export default function Galerija({ slike, naziv }) {
  const [i, izaberi] = useState(0);
  const [uglovi, postavi] = useState({});
  const [otvoren, prikazi] = useState(false);
  const dialog = useRef();
  const pomjeri = korak => izaberi(j => (j+korak+slike.length)%slike.length);
  const otvori = () => {
    prikazi(true);
    dialog.current.showModal();
  };
  const listanje = useListanje(slike.length, pomjeri, otvori);
  const ugao = uglovi[i] || 0;
  const okreni = n => postavi({...uglovi,[i]:(ugao+n+4)%4});
  const zatvori = () => dialog.current.close();
  return <>
    <div className="foto-listanje">
      <button {...listanje} className="galerija-glavna foto-otvori" aria-label="Otvori galeriju"
        onClick={otvori}>
        <img src={slike[i]} alt={naziv} draggable={false}/><span>⛶ &nbsp; {i+1} / {slike.length}</span>
      </button>
      {slike.length > 1 && <>
        <button type="button" className="listaj prethodna" aria-label="Prethodna slika" onClick={() => pomjeri(-1)}>‹</button>
        <button type="button" className="listaj sljedeca" aria-label="Sljedeća slika" onClick={() => pomjeri(1)}>›</button>
      </>}
    </div>
    {slike.length>1 && <div className="galerija-slicice">
      {slike.map((s,j)=><button key={j} className={i===j?'aktivna':''} onClick={()=>izaberi(j)}>
        <img src={s} alt={`Fotografija ${j+1}`}/></button>)}
    </div>}
    <dialog className="foto-dialog" aria-label={naziv} ref={dialog} onClose={()=>{prikazi(false); postavi({});}}
      onKeyDown={e=>{if(e.key==='ArrowRight') pomjeri(1); if(e.key==='ArrowLeft') pomjeri(-1);}}>
      <div className="foto-alati">
        <span aria-live="polite">{i+1} / {slike.length}</span>
        <button aria-label="Rotiraj lijevo" onClick={()=>okreni(-1)}>↶</button>
        <button aria-label="Rotiraj desno" onClick={()=>okreni(1)}>↷</button>
        <button aria-label="Zatvori galeriju" onClick={zatvori}>×</button>
      </div>
      {otvoren && <Pregled key={i+'-'+ugao} src={slike[i]} naziv={naziv} ugao={ugao} pomjeri={pomjeri} zatvori={zatvori}/>}
      {slike.length>1 && <>
        <button className="foto-lijevo" aria-label="Prethodna" onClick={()=>pomjeri(-1)}>‹</button>
        <button className="foto-desno" aria-label="Sljedeća" onClick={()=>pomjeri(1)}>›</button>
      </>}
    </dialog>
  </>;
}
