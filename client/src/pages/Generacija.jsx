import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Mrvice, Ucitavanje } from '../components/Zajednicko.jsx';
import * as I from '../components/Ikone.jsx';

import Silueta from '../components/Silueta.jsx';
import './generacija.css';

function Grupe({g}) {
  const [izbor,oznaci]=useState(null);
  const aktivna=izbor || g.kategorije.find(k=>k.id==='motor' && k.broj) ||
    g.kategorije.find(k=>k.broj) || g.kategorije[0];
  const link=k=>`/dijelovi?generacija=${g.id}&kategorija=${k.slug}`;
  if(!aktivna) return null;
  return <div className="grupe-vozila">
    <div className="grupe-lista">
      {g.kategorije.map(k=><div key={k.id} className={'grupa-red'+(k===aktivna?' aktivna':'')+(!k.broj?' prazna':'')}
        onPointerEnter={e=>{if(e.pointerType==='mouse') oznaci(k);}} onFocus={()=>oznaci(k)}>
        <button type="button" aria-pressed={k===aktivna} onClick={()=>oznaci(k)}>
          <span>{k.naziv}</span><b>{k.broj}</b>
        </button>
        {k.broj>0 ? <Link to={link(k)} aria-label={'Otvori grupu '+k.naziv}><span aria-hidden="true">›</span></Link> : <span/>}
      </div>)}
    </div>
    <div className="grupa-prikaz">
      <Silueta grupa={aktivna.id}/>
      <div className="grupa-opis" aria-live="polite">
        <strong>{aktivna.naziv}</strong>
        {aktivna.broj>0 ? <Link className="dugme" to={link(aktivna)}>Prikaži ({aktivna.broj}) →</Link> : <small>Nema na stanju</small>}
      </div>
    </div>
  </div>;
}

export default function Generacija() {
  const { id } = useParams();
  const [g, setG] = useState(null);
  const [greska, setGreska] = useState('');

  useEffect(() => {
    setG(null); setGreska('');
    api(`/generacije/${id}`).then(setG).catch((e) => setGreska(e.message));
  }, [id]);

  if (greska) return <div className="greska">{greska}</div>;
  if (!g) return <Ucitavanje />;
  const naziv = `${g.marka} ${g.naziv}${g.od_god ? ` (${g.od_god}–${g.do_god || ''})` : ''}`;

  return (
    <>
      <div className="traka">
        <Mrvice stavke={[['Početna', '/'], [g.marka, `/marka/${g.marka_slug}`], [naziv]]} />
      </div>
      <div className="kartica kartica-tijelo">
        <div className="traka">
          <div>
            <h1 style={{ marginBottom: 2 }}>{naziv}</h1>
            <div className="tiho">{g.model}{g.kod ? ` · kod ${g.kod}` : ''}</div>
          </div>
          <Link to={`/dijelovi?generacija=${g.id}`} className="dugme"><I.Lupa />Svi dijelovi ({g.ukupno})</Link>
        </div>
        <h2 style={{ marginTop: 10 }}>Grupe dijelova</h2>
        <Grupe key={g.id} g={g}/>
        {g.ukupno === 0 && (
          <div className="info" style={{ marginTop: 16 }}>
            Za ovo vozilo trenutno nema dijelova na stanju. Pokušajte pretragu po OEM broju, jer isti dio često odgovara i drugim modelima.
          </div>
        )}
      </div>
    </>
  );
}
