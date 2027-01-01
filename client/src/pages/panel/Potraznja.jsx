import { Period, Skraceno, usePotraznja } from '../../components/Potraznja.jsx';
import { Ucitavanje } from '../../components/Zajednicko.jsx';
import { nazivVozila } from '../../../../model.mjs';
import { prikaziDatum } from '../../datum.mjs';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useApp } from '../../store.jsx';

export default function PanelPotraznja() {
  const { cijena } = useApp();
  const { d, greska, dana, setDana } = usePotraznja(api, '/moj-otpad/potraznja');
  if (greska) return <div className="greska">{greska}</div>;
  const maxD = d ? Math.max(...d.moji.dnevno.map(x => x.n), 1) : 1;
  return (
    <div className="kartica kartica-tijelo">
      <div className="traka">
        <h2 style={{ margin: 0 }}>Potražnja za vašim dijelovima</h2>
        <Period dana={dana} setDana={setDana} />
      </div>
      {!d ? <Ucitavanje /> : <>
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
      </>}
    </div>
  );
}
