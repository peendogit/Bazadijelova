import { Period, Skraceno, usePotraznja } from '../../components/Potraznja.jsx';
import { Ucitavanje } from '../../components/Zajednicko.jsx';
import { nazivVozila } from '../../../../model.mjs';
import { prije } from '../../api.js';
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
export default function AdminPotraznja({ api }) {
  const { d, greska, dana, setDana } = usePotraznja(api, '/admin/potraznja');
  if (greska) return <div className="greska">{greska}</div>;
  const t = d?.trziste;
  const maxV = d ? Math.max(...d.vozila.map((v) => v.kupaca), 1) : 1;
  const maxT = d ? Math.max(...d.tipovi.map((v) => v.kupaca), 1) : 1;
  const maxN = d ? Math.max(...d.nema.map((v) => v.kupaca), 1) : 1;
  return (
    <>
      <div className="kartica kartica-tijelo">
        <div className="traka">
          <h2 style={{ margin: 0 }}>Šta kupci traže</h2>
          <Period dana={dana} setDana={setDana} />
        </div>
        <p className="tiho malo" style={{ marginTop: 6 }}>
          Pretrage, pregledi i upiti kupaca na cijelom sajtu (svi otpadi). Kupci su anonimni.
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
                vrijednost={v.kupaca} max={maxV}
                brojevi={<><span>{v.kupaca} kupaca</span><span>{v.pretraga} pretraga</span><span>{v.pregleda} pregleda</span>{v.upita > 0 && <span>{v.upita} upita</span>}{v.narudzbi > 0 && <span>{v.narudzbi} naručeno</span>}<span>na sajtu {v.na_trzistu} dijelova</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Najtraženiji dijelovi</h3>
            {!d.tipovi.length && <p className="tiho malo">Još nema podataka za ovaj period.</p>}
            <Skraceno lista={d.tipovi}>{(v) => (
              <Red key={v.tip_id} naziv={v.naziv} vrijednost={v.kupaca} max={maxT}
                brojevi={<><span>{v.kupaca} kupaca</span>{v.ozbiljnih > 0 && <span>{v.ozbiljnih} upita/narudžbi</span>}<span>na sajtu {v.na_trzistu}</span></>} />
            )}</Skraceno>
          </div>
          <div className="kartica kartica-tijelo">
            <h3 style={{ marginTop: 0 }}>Traže, a niko nema</h3>
            <p className="tiho malo" style={{ marginTop: 0 }}>Pretrage bez ijednog rezultata i „Tražim dio” zahtjevi.</p>
            {!d.nema.length && <p className="tiho malo">Nema neispunjenih traženja u ovom periodu.</p>}
            <Skraceno lista={d.nema}>{(v) => (
              <Red key={v.pojam} naziv={v.je_oem ? <code>{v.pojam}</code> : v.pojam} vrijednost={v.kupaca} max={maxN}
                oznaka={v.zahtjev ? <span className="potr-oznaka prilika">tražim dio</span> : null}
                brojevi={<><span>{v.kupaca} kupaca</span><span>{v.puta} puta</span><span>zadnje {prije(v.zadnje)}</span></>} />
            )}</Skraceno>
          </div>
        </div>
      )}
    </>
  );
}
