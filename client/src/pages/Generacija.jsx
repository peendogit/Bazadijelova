import {usePamtim} from '../pamcenje.js';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Mrvice, Ucitavanje } from '../components/Zajednicko.jsx';
import * as I from '../components/Ikone.jsx';

import { normalno } from '../components/Izbor.jsx';
import './generacija.css';

const primjeri={
  airbag:'Vazdušni jastuci za vozača, suvozača i sjedišta',
  senzori:'Parking senzori, releji, senzor pritiska',
  moduli:'Akumulator, računar motora, moduli',
  enterijer:'Sjedišta, nasloni, pretinci, tepisi',
  gorivo:'Rezervoar, pumpa i crijeva goriva',
  grijanje:'Hladnjak, kompresor klime, ventilator',
  instrumenti:'Kilometar sat, displej, dugmad',
  izduv:'Auspuh, katalizator, DPF, lambda sonda',
  naprijed:'Farovi, hauba, prednji branik, blatobran',
  nazad:'Stop svjetla, zadnji branik, spojler',
  karoserija:'Lajsne, zaštita poda, amortizer gepeka',
  kocnice:'Diskovi, kliješta, ABS pumpa, ručna kočnica',
  pogon:'Mjenjač, kvačilo, zamajac, kardan',
  motor:'Motor, alternator, anlaser, dizne',
  pranje:'Brisači, prskalice, pumpica za staklo',
  prednji:'Prednji amortizeri, opruge, letva volana',
  prozori:'Šoferšajbna, bočna i zadnja stakla',
  retrovizori:'Lijevi i desni vanjski retrovizor',
  sasija:'Krov, stranice vozila, kuka za vuču',
  volan:'Volan, stub volana, pedale gasa i kočnice',
  vrata:'Vrata, brave, podizači stakala, gepek',
  zadnji:'Zadnji amortizeri, opruge, ležajevi',
  ostalo:'Krovni nosači, antena, kablovi'
};

const rijeci = s => normalno(s).replace(/ije/g,'e').replace(/mjenjac/g,'menjac').replace(/sjedist/g,'sedist')
  .split(/[^a-z0-9]+/).filter(Boolean);

function Grupe({g}) {
  const [unos,trazi]=usePamtim('Generacija.unos','');
  const trazeno=rijeci(unos);
  const lista=g.kategorije.map(k=>{
    const opis=primjeri[k.id]||'';
    const glavno=rijeci(k.naziv+' '+opis);
    const sve=glavno.concat(rijeci((k.tipovi||[]).join(' ')));
    const rang=trazeno.every(t=>glavno.some(r=>r.startsWith(t)))?0:
      trazeno.every(t=>sve.some(r=>r.startsWith(t)))?1:2;
    return {...k,opis,rang};
  }).filter(k=>k.rang<2).sort((a,b)=>a.rang-b.rang);

  return <>
    <div className="grupa-trazi">
      <label htmlFor="trazi-grupu">Koji dio tražite?</label>
      <div className="polje-pretrage"><I.Lupa/>
        <input id="trazi-grupu" type="search" placeholder="Npr. far, sjedište ili akumulator"
          value={unos} onChange={e=>trazi(e.target.value)}/>
      </div>
    </div>
    {trazeno.length>0 && <div role="status" className="grupa-rez">
      {lista.length?'Broj grupa: '+lista.length:'Nema odgovarajuće grupe.'}
      <Link to={'/dijelovi?generacija='+g.id+'&q='+encodeURIComponent(unos.trim())}>Traži u oglasima →</Link>
    </div>}
    <div className="grupe-vozila">
      {lista.map(k=>{
        const sadrzaj=<>
          <img className="crtez-grupe" alt="" loading="lazy" width="384" height="341" src={`/sklopovi/${k.id}.webp`}/>
          <div className="grupa-tekst">
            <h3>{k.naziv}</h3>
            <span>{k.opis}</span>
            <b>{k.broj ? <>Na stanju · {k.broj}<span aria-hidden="true">→</span></> : 'Nema na stanju'}</b>
          </div>
        </>;
        return k.broj ? <Link key={k.id} className="grupa-kartica"
          to={`/dijelovi?generacija=${g.id}&kategorija=${k.slug}`}>{sadrzaj}</Link>
          : <div key={k.id} className="grupa-kartica prazna">{sadrzaj}</div>;
      })}
    </div>
  </>;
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
