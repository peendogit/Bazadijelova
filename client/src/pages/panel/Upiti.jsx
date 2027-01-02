import {usePamtim} from '../../pamcenje.js';
import {Pise} from './Pisanje.jsx';
import Potpis from '../../components/Potpis.jsx';
import { useStranica } from '../../useStranica.js';
import Stranice from '../../components/Stranice.jsx';
// Panel otpada: upiti kupaca
import { prikaziDatum } from '../../datum.mjs';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Ucitavanje } from '../../components/Zajednicko.jsx';


// ---------- Upiti ----------

function PanelUpiti({ onPromjena }) {
  const [broj, idi] = usePamtim('Upiti.broj',1);
  const {lista, jos, greska, ucitaj} = useStranica('/moj-otpad/upiti'+location.search,broj);
  const [odgovori, setOdgovori] = usePamtim('Upiti.odgovori',{});
  async function snimi(u, status) {
    try {await api(`/moj-otpad/upiti/${u.id}`, { metoda: 'PUT', tijelo: u.za_cijenu ? {cijena:odgovori[u.id]} : { odgovor: odgovori[u.id] || null, status } });
      setOdgovori(staro=>{const novi={...staro};delete novi[u.id];return novi;});
    } catch(e){alert(e.message);}
    ucitaj(); onPromjena();
  }
  const ponovi = <button className="dugme obrub malo" onClick={ucitaj}>Učitavanje nije uspjelo · Pokušaj ponovo</button>;
  if (!lista) return greska ? ponovi : <Ucitavanje />;
  return (
    <div className="kartica kartica-tijelo">
      <h2>Upiti</h2>
      {greska && ponovi}
      {!lista.length && <p className="tiho">Još nema upita.</p>}
      <div className="panel-upiti">
        {lista.map((u) => (
          <article data-povratak={u.id} key={u.id} data-posao="upiti" data-broj={u.id}>
            <Pise vrsta="upiti" broj={u.id}/>
            {u.ponudjen&&<div className="info">Već ponuđeno drugom kupcu · {u.ponudjen.ime} · {u.ponudjen.cijena} KM · {prikaziDatum(u.ponudjen.vrijeme,true)}</div>}
            <Potpis osoba={u.potpis}/>
            <div className="nar-red">
              <strong>{u.dio && u.dio_id ? <Link className="naruceni-dio" to={`/dio/${u.dio_id}`}>{u.dio}</Link> : u.dio || 'Opšti upit'}</strong>
              <span className={`status status-${u.status}`}>{{novi:'Novi', odgovoren:'Odgovoreno', zatvoren:'Zatvoreno'}[u.status]}</span>
            </div>
            <div className="nar-red malo">
              <span>{u.ime}{u.telefon && <> · <a href={`tel:${u.telefon}`}>{u.telefon}</a></>}</span>
              <span className="tiho">{prikaziDatum(u.kreiran, true)}</span>
            </div>
            {u.poruka && <p style={{whiteSpace:'pre-line'}}>{u.poruka}</p>}
            {u.odgovor && <div className="info upit-odgovor"><b>Vaš odgovor</b><div>{u.odgovor}</div></div>}
            {u.ponuda_km != null && <div className="info upit-odgovor nar-red">
              <strong>{u.ponuda_km} KM</strong>
              <span>{Date.parse(u.vrijedi_do) > Date.now() ? 'Važi do ' + prikaziDatum(u.vrijedi_do, true) : 'Ponuda je istekla'}</span>
            </div>}
            {u.za_cijenu && u.status==='novi' && <div className="info upit-unos">
              {u.prijedlog && <button className="dugme obrub malo" onClick={()=>setOdgovori({...odgovori,[u.id]:u.prijedlog})}>Predloži cijenu · {u.prijedlog} KM</button>}
              <input aria-label="Cijena u KM" className="unos" inputMode="decimal" placeholder="Cijena u KM" value={odgovori[u.id]||''} onChange={e=>setOdgovori({...odgovori,[u.id]:e.target.value})}/>
              <button className="dugme malo" disabled={!odgovori[u.id]} onClick={()=>snimi(u)}>Pošalji cijenu</button>
            </div>}
            {!u.za_cijenu && u.status === 'novi' && (
              <div className="info upit-unos">
                <textarea className="unos" rows="2" placeholder="Napišite odgovor kupcu"
                  value={odgovori[u.id] || ''} onChange={(e) => setOdgovori({ ...odgovori, [u.id]: e.target.value })} />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="dugme malo" disabled={!odgovori[u.id]} onClick={() => snimi(u, 'odgovoren')}>Odgovori</button>
                  <button className="dugme obrub malo" onClick={() => snimi(u, 'zatvoren')}>Riješeno telefonom</button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
      <Stranice broj={broj} jos={jos} idi={idi} naziv="Upiti" />
    </div>
  );
}

export default PanelUpiti;
