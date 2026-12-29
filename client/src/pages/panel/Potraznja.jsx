// Panel otpada: potražnja
import { prikaziDatum } from '../../datum.mjs';
import { nazivVozila } from '../../../../model.mjs';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, prije } from '../../api.js';
import { useApp } from '../../store.jsx';
import { Ucitavanje } from '../../components/Zajednicko.jsx';


// ---------- Potražnja ----------

function Red({ naziv, pod, vrijednost, max, oznaka, brojevi }) {
  return (
    <div className="potr-red">
      <div><div className="potr-naziv">{naziv}</div>{pod && <div className="tiho malo">{pod}</div>}</div>
      {oznaka}
      <div className="potr-traka"><span style={{ width: `${Math.max(3, (vrijednost / (max || 1)) * 100)}%` }} /></div>
      {brojevi && <div className="potr-brojevi">{brojevi}</div>}
    </div>
  );
}


function OznakaZalihe({ kodMene, naTrzistu }) {
  if (kodMene > 0) return <span className="potr-oznaka imam">imate {kodMene}</span>;
  if (naTrzistu === 0) return <span className="potr-oznaka nema">niko nema</span>;
  return <span className="potr-oznaka prilika">nemate</span>;
}


function Skraceno({ lista, n = 8, children }) {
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


function PanelPotraznja() {
  const { cijena } = useApp();
  const [dana, setDana] = useState(30);
  const [d, setD] = useState(null);
  const [greska, setGreska] = useState('');
  useEffect(() => { setD(null); api(`/moj-otpad/potraznja?dana=${dana}`).then(setD).catch((e) => setGreska(e.message)); }, [dana]);
  if (greska) return <div className="greska">{greska}</div>;
  const t = d?.trziste;
  const maxV = d ? Math.max(...d.vozila.map((v) => v.kupaca), 1) : 1;
  const maxT = d ? Math.max(...d.tipovi.map((v) => v.kupaca), 1) : 1;
  const maxN = d ? Math.max(...d.nema.map((v) => v.kupaca), 1) : 1;
  const maxD = d ? Math.max(...d.moji.dnevno.map((x) => x.n), 1) : 1;
  return (
    <>
      <div className="kartica kartica-tijelo">
        <div className="traka">
          <h2 style={{ margin: 0 }}>Šta kupci traže</h2>
          <div className="izbor-perioda">
            {[[7, '7 dana'], [30, '30 dana'], [90, '3 mjeseca'], [365, 'godina']].map(([n, l]) => (
              <button key={n} className={dana === n ? 'aktivan' : ''} onClick={() => setDana(n)}>{l}</button>
            ))}
          </div>
        </div>
        <p className="tiho malo" style={{ marginTop: 6 }}>
          Pretrage, pregledi i upiti kupaca na cijelom sajtu (svi otpadi). Kupci su anonimni. Pomaže da znate koja vozila da kupujete i koje dijelove da prvo skinete i unesete.
        </p>
        {!d ? <Ucitavanje /> : (
          <div className="brojke">
            <div className="brojka"><b>{t.kupaca.toLocaleString('bs-BA')}</b><span>kupaca (dnevno različitih)</span></div>
            <div className="brojka"><b>{t.pretraga.toLocaleString('bs-BA')}</b><span>pretraga</span></div>
            <div className="brojka"><b>{t.pregleda.toLocaleString('bs-BA')}</b><span>pregleda dijelova</span></div>
            <div className="brojka"><b>{t.upita + t.zahtjeva}</b><span>upita i „tražim dio”</span></div>
            <div className="brojka"><b>{t.narudzbi}</b><span>naručenih dijelova</span></div>
          </div>
        )}
      </div>
      {d && (
        <div className="potr-mreza">
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Najtraženija vozila</h3>
            {!d.vozila.length && <p className="tiho malo">Još nema podataka za ovaj period.</p>}
            <Skraceno lista={d.vozila}>{(v) => (
              <Red key={v.generacija_id} naziv={nazivVozila(v)}
                vrijednost={v.kupaca} max={maxV} oznaka={<OznakaZalihe kodMene={v.kod_mene} naTrzistu={v.na_trzistu} />}
                brojevi={<><span>{v.kupaca} kupaca</span><span>{v.pretraga} pretraga</span><span>{v.pregleda} pregleda</span>{v.upita > 0 && <span>{v.upita} upita</span>}{v.narudzbi > 0 && <span>{v.narudzbi} naručeno</span>}<span>na sajtu {v.na_trzistu} dijelova</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Najtraženiji dijelovi</h3>
            {!d.tipovi.length && <p className="tiho malo">Još nema podataka za ovaj period.</p>}
            <Skraceno lista={d.tipovi}>{(v) => (
              <Red key={v.tip_id} naziv={v.naziv} vrijednost={v.kupaca} max={maxT}
                oznaka={<OznakaZalihe kodMene={v.kod_mene} naTrzistu={v.na_trzistu} />}
                brojevi={<><span>{v.kupaca} kupaca</span>{v.ozbiljnih > 0 && <span>{v.ozbiljnih} upita/narudžbi</span>}<span>na sajtu {v.na_trzistu}</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Traže, a niko nema</h3>
            <p className="tiho malo" style={{ marginTop: 0 }}>Pretrage bez ijednog rezultata i „Tražim dio” zahtjevi. Ako imate ovo na placu, unesite ga.</p>
            {!d.nema.length && <p className="tiho malo">Nema neispunjenih traženja u ovom periodu.</p>}
            <Skraceno lista={d.nema}>{(v) => (
              <Red key={v.pojam} naziv={v.je_oem ? <code>{v.pojam}</code> : v.pojam} vrijednost={v.kupaca} max={maxN}
                oznaka={v.zahtjev ? <span className="potr-oznaka prilika">tražim dio</span> : null}
                brojevi={<><span>{v.kupaca} kupaca</span><span>{v.puta} puta</span><span>zadnje {prije(v.zadnje)}</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Vaši dijelovi</h3>
            <div className="brojke">
              <div className="brojka"><b>{d.moji.pregleda}</b><span>pregleda</span></div>
              <div className="brojka"><b>{d.moji.upita}</b><span>upita</span></div>
              <div className="brojka"><b>{d.moji.narudzbi}</b><span>naručeno</span></div>
            </div>
            <div className="potr-dani" title="Pregledi vaših dijelova po danima">
              {d.moji.dnevno.map((x) => <span key={x.dan} title={`${prikaziDatum(x.dan)}: ${x.n}`} style={{ height: `${(x.n / maxD) * 100}%` }} />)}
            </div>
            <h4 style={{ margin: '14px 0 4px' }}>Najgledaniji</h4>
            {!d.moji.dijelovi.length && <p className="tiho malo">Još niko nije gledao vaše dijelove u ovom periodu.</p>}
            <Skraceno lista={d.moji.dijelovi}>{(x) => (
              <div key={x.id} className="potr-red">
                <div><Link to={`/dio/${x.id}`} className="potr-naziv">{x.naziv}</Link>
                  <div className="tiho malo">{nazivVozila(x)}{x.oem ? ` · ${x.oem}` : ''} · {x.cijena_km > 0 ? cijena(x.cijena_km) : 'na upit'}{x.status !== 'aktivan' ? ` · ${x.status}` : ''}</div></div>
                <div className="malo" style={{ textAlign: 'right' }}><b>{x.pregleda}</b> pregleda{x.upita ? <div className="tiho">{x.upita} upita</div> : null}</div>
              </div>
            )}</Skraceno>
            {d.moji.dijelovi.some((x) => x.pregleda >= 5 && !x.upita && !x.narudzbi) && (
              <p className="tiho malo">Dio s puno pregleda a bez upita često ima previsoku cijenu ili loše slike.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default PanelPotraznja;
