import { useEffect, useState } from 'react';

const norm = s => s.toLowerCase().replaceAll('đ','dj').normalize('NFD').replace(/[\u0300-\u036f\s-]/g,'');
const prioritet = broj => broj === '76300' ? 0 : broj.endsWith('000') ? 1 : broj.endsWith('00') ? 2 : 3;

export default function Mjesto({ pocetno = {}, obavezno = true, promjena }) {
  const [grad, G] = useState(pocetno.grad || '');
  const [broj, B] = useState(pocetno.postanski_broj || '');
  const [polje, P] = useState('');
  const [poste, S] = useState([]);
  useEffect(() => {
    import('../poste-bih.json').then(({default: podaci}) => {
      S(Object.entries(podaci).map(([kod, naziv]) => ({kod, naziv, kljuc:norm(naziv)}))
        .sort((a,b) => prioritet(a.kod)-prioritet(b.kod) || a.naziv.localeCompare(b.naziv,'bs')));
    }).catch(() => {}); // Ručni unos radi i bez liste.
  }, []);
  const upit = norm(polje === 'grad' ? grad : broj);
  const lista = polje && upit ? poste.filter(p => polje === 'broj' ? p.kod.startsWith(upit)
    : p.kljuc.includes(upit) || p.kod.startsWith(upit))
    .sort((a,b) => Number(b.kljuc.startsWith(upit))-Number(a.kljuc.startsWith(upit))) : [];
  function izmijeni(g,b) {
    G(g); B(b);
    promjena?.({grad:g, postanski_broj:b});
  }
  function prijedlozi(ime) {
    return polje === ime && lista.length > 0 && <div className="poste-izbor">
      {lista.map(p => <button key={p.kod} type="button" onMouseDown={e=>e.preventDefault()}
        onClick={()=>{ izmijeni(p.naziv,p.kod); P(''); }}>
        {p.naziv} <b>{p.kod}</b>
      </button>)}
    </div>;
  }
  return <div className="mjesto-polja" onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) P('');}}
    onKeyDown={e=>{if(e.key==='Escape') P('');}}>
    <div>
      <label>Grad<input className="unos" name="grad" required={obavezno} value={grad} autoComplete="off"
        placeholder="Grad ili broj pošte" onFocus={()=>P('grad')}
        onChange={e=>{P('grad'); izmijeni(e.target.value,'');}} /></label>
      {prijedlozi('grad')}
    </div>
    <div>
      <label>Poštanski broj<input className="unos" name="postanski_broj" value={broj} inputMode="numeric"
        pattern="[0-9]{5}" maxLength={5} required={obavezno} placeholder="76300" autoComplete="off"
        onFocus={()=>P('broj')} onChange={e=>{P('broj'); izmijeni(grad,e.target.value);}} /></label>
      {prijedlozi('broj')}
    </div>
  </div>;
}
