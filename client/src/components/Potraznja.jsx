import { useEffect, useState } from 'react';

export function usePotraznja(api, putanja) {
  const [dana, setDana] = useState(30);
  const [d, setD] = useState(null);
  const [greska, setGreska] = useState('');
  useEffect(() => {
    const c = new AbortController();
    setD(null);
    setGreska('');
    api(`${putanja}?dana=${dana}`, {signal:c.signal})
      .then(x=>{ if (!c.signal.aborted) setD(x); })
      .catch(e=>{ if (!c.signal.aborted) setGreska(e.message); });
    return () => c.abort();
  }, [api, putanja, dana]);
  return { d, greska, dana, setDana };
}

export function Period({ dana, setDana }) {
  return (
          <div className="izbor-perioda">
            {[[7, '7 dana'], [30, '30 dana'], [90, '3 mjeseca'], [365, 'godina']].map(([n, l]) => (
              <button key={n} className={dana === n ? 'aktivan' : ''} onClick={() => setDana(n)}>{l}</button>
            ))}
          </div>
  );
}

export function Skraceno({ lista, n = 8, children }) {
  const [sve, setSve] = useState(false);
  return (
    <>
      {(sve ? lista : lista.slice(0, n)).map(children)}
      {lista.length > n && (
        <button className="dugme obrub malo" style={{ marginTop: 8 }} onClick={() => setSve(!sve)}>
          {sve ? 'Prikaži manje' : `Prikaži sve (${lista.length})`}
        </button>
      )}
    </>
  );
}
