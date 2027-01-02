export default function Potpis({osoba:r,telefon}){
  if(!r)return null;
  const tel=r.telefon||telefon;
  const broj=tel?.replace(/[^+0-9]/g,'');
  return <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBlock:6,overflowWrap:'anywhere'}}>
    {r.foto?<img width="32" height="32" style={{borderRadius:'50%'}} alt="" src={r.foto}/>:
    <b style={{padding:'6px 9px',borderRadius:20,background:'#e8f1fa',color:'#24517b'}}>{r.ime.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</b>}
    <strong>{r.ime}</strong><small>· {r.uloga}</small>
    {broj&&<details><summary>Kontakt</summary><a href={'tel:'+broj}>{tel}</a> · <a href={'viber://chat?number='+encodeURIComponent(broj)}>Viber</a> · <a href={'https://wa.me/'+broj.replace('+','')}>WhatsApp</a></details>}
  </div>;
}
