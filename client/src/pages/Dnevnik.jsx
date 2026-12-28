import { prikaziDatum } from '../datum.mjs';
import { useEffect, useState } from 'react';
import { Ucitavanje } from '../components/Zajednicko.jsx';

export default function Dnevnik({ api }) {
  const [redovi, postavi] = useState(null);
  const [greska, prijavi] = useState('');
  const [krug, osvjezi] = useState(0);
  useEffect(() => {
    const kontroler = new AbortController();
    prijavi('');
    api('/admin/dnevnik', { signal: kontroler.signal, osvjezi: krug > 0 }).then(postavi)
      .catch(e => { if (!kontroler.signal.aborted) prijavi(e.message); });
    return () => kontroler.abort();
  }, [krug]);
  return (
    <section className="kartica kartica-tijelo">
      <div className="traka">
        <h2 style={{ margin: 0 }}>Dnevnik administracije</h2>
        <button className="dugme malo obrub" onClick={() => osvjezi(n => n + 1)}>Osvježi</button>
      </div>
      <p className="tiho malo">Posljednjih 100 prijava, odjava i izmjena. Zapisi se čuvaju 180 dana.</p>
      {greska ? <p role="alert">{greska}</p> : !redovi ? <Ucitavanje /> :
        !redovi.length ? <p>Još nema zapisa.</p> :
          <div className="lista-stavki">
            {redovi.map(r => (
              <div key={r.id}>
                <div className="traka" style={{ marginBottom: 4 }}>
                  <b>{r.radnja}</b>
                  <span className="malo">{!r.status ? 'Ishod nije potvrđen' : r.status < 400 ? 'Uspješno' : 'Neuspješno (' + r.status + ')'}</span>
                </div>
                <span className="tiho malo">{prikaziDatum(r.vrijeme, 'sekunde')} · {r.ime || 'Administrator'} #{r.admin_id}</span>
              </div>
            ))}
          </div>}
    </section>
  );
}
