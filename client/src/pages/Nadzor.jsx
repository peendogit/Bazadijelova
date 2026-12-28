import { prikaziDatum } from '../datum.mjs';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, dioUrl } from '../api.js';
import { internetId } from '../../../internet-id.mjs';
import { Ucitavanje } from '../components/Zajednicko.jsx';

const datum = t => t ? prikaziDatum(t, 'sekunde') : 'Nikad';
const ms = n => n == null ? '—' : n + ' ms';

function Podaci({ url, naslov, children, ucitaj = api }) {
  const [krug, osvjezi] = useState(0);
  const [rez, postavi] = useState(null);
  useEffect(() => {
    const c = new AbortController();
    postavi(null);
    ucitaj(url,{signal:c.signal, osvjezi:krug>0}).then(data => {
      if (!c.signal.aborted) postavi({data});
    }).catch(e => { if (!c.signal.aborted) postavi({greska:e.message}); });
    return () => c.abort();
  }, [url,krug,ucitaj]);
  return <>
    <div className="traka">
      <h2>{naslov}</h2>
      <button className="dugme obrub malo" disabled={!rez} onClick={()=>osvjezi(krug+1)}>Osvježi</button>
    </div>
    {!rez ? <Ucitavanje /> : rez.greska ? <p role="alert">{rez.greska}</p> : children(rez.data)}
  </>;
}

const indeksi = {
  idx_ponuda_generacija:'Generacije', idx_ponuda_otpad:'Brojanje oglasa',
  idx_ponuda_model_trgm:'Model iz programa', idx_ponuda_opis_trgm:'Tekst pretrage',
  idx_ponuda_oem_trgm:'Dio OEM broja', idx_dijelovi_interna:'Interna šifra',
  idx_dijelovi_oem:'Tačan OEM', idx_drugi_oem_pocetak:'Drugi OEM',
  idx_dijelovi_javni_tip_norm:'Tip dijela', idx_tockovi_ponuda:'Točkovi', idx_ponuda_novo:'Najnoviji oglasi'
};

export function Performanse() {
  return <section className="nadzor"><Podaci naslov="Performanse" url="/admin/performanse">{p => {
    const spremni = p.indeksi.filter(i=>i.spreman).length;
    const problemi = p.otpadi.filter(o=>!o.svjez || o.greska).length;
    return <>
      <div className="kartica kartica-tijelo">
        <h3>Brzina pretrage</h3>
        <p className="tiho">Do 2.000 posljednjih zahtjeva u zadnjih sat vremena na ovom procesu. Mjerenje se resetuje nakon restarta.</p>
        <div className="brojke">
          {[[p.broj,'Zahtjeva'],[ms(p.prosjek),'Prosjek'],[ms(p.p95),'95% završeno do'],[p.spori,'Preko '+ms(p.prag)],[p.greske,'Greške']].map(([v,k])=>
            <div className="brojka" key={k}><b>{v}</b><span>{k}</span></div>)}
        </div>
        {!p.broj && <p>Još nema mjerenja. Pokrenite pretragu pa osvježite prikaz.</p>}
        {p.rute.map(r=><div className="n-red" key={r.ruta}><span><b>{r.ruta}</b> · {r.broj} zahtjeva</span>
          <span>Prosjek {ms(r.prosjek)} · spori {r.spori}</span></div>)}
      </div>
      <details className="kartica kartica-tijelo">
        <summary>Najsporije pretrage ({p.najsporiji.length})</summary>
        {!p.najsporiji.length && <p>Nema pretraga preko {ms(p.prag)}.</p>}
        {p.najsporiji.map((x,i)=><div className="n-red" key={i}>
          <div>{x.ruta} · {x.filteri || 'bez filtera'}<div className="tiho malo">{datum(x.vrijeme)} · HTTP {x.status}</div></div>
          <b className="n-oprez">{ms(x.ms)}</b></div>)}
      </details>
      <details className="kartica kartica-tijelo" open={spremni!==p.indeksi.length}>
        <summary>Indeksi · spremno {spremni} od {p.indeksi.length}</summary>
        {p.indeksi.map(x=><div className="n-red" key={x.ime}><div>{indeksi[x.ime] || x.ime}<div className="tiho malo">{x.ime}</div></div>
          <b className={x.spreman?'n-ok':'n-oprez'}>{x.spreman?'Spreman':x.spreman===null?'Nedostaje':'Nije spreman'}</b></div>)}
      </details>
      <details className="kartica kartica-tijelo" open={problemi>0}>
        <summary>Sinhronizacija · za provjeru {problemi} od {p.otpadi.length}</summary>
        <p className="tiho">Odobreni otpadi i posljednja potvrda stanja. Prag je {p.sati} h.</p>
        {p.otpadi.map(o=><div className="n-red" key={o.id}><div>{o.naziv}<div className="tiho malo">{datum(o.stanje_potvrdjeno)}</div></div>
          <b className={o.svjez&&!o.greska?'n-ok':'n-oprez'}>{o.greska?'Greška':o.svjez?'Ažurno':'Bez svježe potvrde'}</b></div>)}
      </details>
    </>;
  }}</Podaci></section>;
}

export function Duplikati({otpadi, ucitaj}) {
  const [otpad, izaberi] = useState('');
  const [vrsta, kriterij] = useState('sifra');
  const [strana, listaj] = useState(1);
  const url = '/admin/duplikati?' + new URLSearchParams({otpad, vrsta, strana});
  return <section className="nadzor">
    <div className="kartica kartica-tijelo">
      <h2>Mogući duplikati</h2>
      <p className="tiho">Oglasi se porede samo unutar istog otpada. Pregled ne mijenja zalihe.</p>
      <label>Otpad<select className="unos" value={otpad} onChange={e=>{izaberi(e.target.value);listaj(1);}}>
        <option value="">Svi otpadi</option>
        {otpadi.map(o=><option value={o.id} key={o.id}>{o.naziv} · {o.grad}</option>)}
      </select></label>
      <label>Podudaranje<select className="unos" value={vrsta} onChange={e=>{kriterij(e.target.value);listaj(1);}}>
        <option value="sifra">Ista interna šifra</option>
        <option value="slika">Isti naziv i adresa prve slike</option>
      </select></label>
    </div>
    <Podaci ucitaj={ucitaj} key={url} url={url} naslov="Rezultati">{p=><>
      <p role="status">{p.ukupno ? 'Grupa za provjeru · '+p.ukupno : 'Nema podudaranja po ovom kriteriju.'}</p>
      {p.grupe.map(g=><article className="kartica kartica-tijelo" key={g.oglasi[0].id}>
        <h3>{g.otpad}</h3>
        <b>Oglasa u grupi · {g.broj}</b>{g.broj>10 && ' (prvih 10)'}
        {g.oglasi.map(d=><Link className="n-oglas" key={d.id} to={dioUrl(d)} target="_blank" rel="noopener">
          {d.slika && <img loading="lazy" src={d.slika} alt="" />}
          <div><b>{d.naziv}</b> · {Number(d.cijena)>0 ? d.cijena+' KM' : 'Na upit'}
            <div className="tiho malo">{internetId(d.id,g.otpad_id)} · Šifra {d.sifra || '—'} · OEM {d.oem || '—'}</div>
          </div>
        </Link>)}
      </article>)}
      {(strana>1 || p.ukupno>20) && <div className="traka">
        <button className="dugme obrub" disabled={strana===1} onClick={()=>listaj(strana-1)}>Prethodna</button>
        <span>{strana}</span><button className="dugme obrub" disabled={strana*20>=p.ukupno} onClick={()=>listaj(strana+1)}>Dalje</button>
      </div>}
    </>}</Podaci>
  </section>;
}
