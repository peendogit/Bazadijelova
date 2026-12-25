import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { Auto } from '../components/Ikone.jsx';
import { Ucitavanje } from '../components/Zajednicko.jsx';
import { ListaDijelova } from './Dijelovi.jsx';

function Podaci({ v }) {
  return <>
    {v.podaci.slika ? <img src={v.podaci.slika} alt="" loading="lazy" /> : <Auto width="48" />}
    <div>
      <strong>{v.podaci.naziv} · #{v.id}</strong>
      <div>{v.podaci.opis}</div>
      <div className="tiho">{v.otpad} · {v.grad}</div>
      <b>Dostupni dijelovi ({v.broj})</b>
    </div>
  </>;
}

export default function Vozila() {
  const { id } = useParams();
  const [sp, postavi] = useSearchParams();
  const q = sp.get('q') || '';
  const prije = sp.get('prije');
  const url = id ? '/donori/' + encodeURIComponent(id) : '/donori' + qs({ q, prije });
  const [rez, setRez] = useState({});
  useEffect(() => {
    const c = new AbortController();
    api(url, { signal: c.signal }).then(data => setRez({ url, data }))
      .catch(e => { if (!c.signal.aborted) setRez({ url, greska: e.message }); });
    return () => c.abort();
  }, [url]);
  const data = rez.url === url && rez.data;
  const stanje = rez.url === url && rez.greska ? <p role="alert">{rez.greska}</p> : <Ucitavanje />;
  if (id) return <>
    <Link to="/vozila">← Sva vozila</Link>
    {!data ? stanje : <>
      <div className="kartica donor"><Podaci v={data} /></div>
      <ListaDijelova fiksno={{ donor: data.id }} />
    </>}
  </>;
  return <>
    <section className="kartica kartica-tijelo">
      <h1>Vozila za dijelove</h1>
      <form className="traka" onSubmit={e => {
        e.preventDefault();
        const tekst = e.currentTarget.elements.upit.value.trim();
        postavi(tekst ? { q: tekst } : {});
      }}>
        <input key={q} className="unos" name="upit" type="search" defaultValue={q} maxLength={100}
          aria-label="Pretraga vozila" placeholder="Marka, model, motor ili otpad" />
        <button className="dugme">Traži</button>
      </form>
    </section>
    {!data ? stanje : <>
      <div className="donori">{data.vozila.map(v =>
        <Link className="kartica donor" key={v.id} to={'/vozila/' + v.id}><Podaci v={v} /></Link>)}</div>
      {!data.vozila.length && <p>{q ? 'Nema vozila za ovu pretragu.' : 'Trenutno nema vozila s povezanim dijelovima.'}</p>}
      <div className="traka">
        {(q || prije) && <Link to="/vozila">Sva vozila</Link>}
        {data.dalje && <Link className="dugme" to={qs({ q, prije:data.dalje })}>Dalje →</Link>}
      </div>
    </>}
  </>;
}
