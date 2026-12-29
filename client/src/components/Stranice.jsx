export default function Stranice({broj, jos, idi, naziv}) {
  if (!jos && broj === 1) return null;
  return <nav className="nar-red" aria-label={naziv}>
    <button className="dugme obrub malo" disabled={broj === 1} onClick={() => idi(broj-1)}>← Nazad</button>
    <b>{broj}</b>
    <button className="dugme obrub malo" disabled={!jos} onClick={() => idi(broj+1)}>Dalje →</button>
  </nav>;
}
