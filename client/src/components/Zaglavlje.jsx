import useNazad from './useNazad.js';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../store.jsx';
import { SRBIJA } from '../api.js';
import * as I from './Ikone.jsx';
import DemoPrijava from './DemoPrijava.jsx';
import { InstalirajStavka } from './Instaliraj.jsx';

export default function Zaglavlje() {
  const { korisnik, odjava, korpa, sacuvano, valuta, sljedecaValuta } = useApp();
  const [meni, setMeni] = useState(false);
  const nav = useNavigate();
  const zatvori = () => setMeni(false);
  useNazad(meni, zatvori);

  return (
    <>
      <header className="zaglavlje">
        <div className="zaglavlje-unutra">
          <button className="ikona-dugme" onClick={() => setMeni(true)} aria-label="Meni"><I.Meni /></button>
          <Link to="/" className="logo"><I.LogoZnak className="logo-znak" /><span>baza<b>{SRBIJA ? 'delova' : 'dijelova'}</b></span></Link>
          <div className="razmak" />
          <Link className="bd-link" to="/dijelovi">Dijelovi</Link>
          <Link className="bd-link" to="/vozila">Vozila</Link>
          <Link className="bd-link" to="/tockovi/felne">Točkovi</Link>
          <Link to="/sacuvano" className="ikona-dugme sakrij-mob" aria-label="Sačuvano">
            <I.Zastavica />{sacuvano.length > 0 && <span className="znacka">{sacuvano.length}</span>}
          </Link>
          {korisnik?.provjera==='odobren' && <Link to="/korpa" className="ikona-dugme" aria-label="Korpa">
            <I.Korpa />{korpa.length > 0 && <span className="znacka">{korpa.length}</span>}
          </Link>}
          <button className="valuta" onClick={sljedecaValuta} title="Promijeni valutu">
            {valuta}
          </button>
          <button
            className={`avatar ${korisnik ? 'prijavljen' : ''}`}
            onClick={() => nav(korisnik ? (korisnik.uloga === 'kupac' ? '/moj-nalog' : korisnik.uloga === 'admin' ? '/admin' : '/panel') : '/prijava')}
            aria-label="Nalog"
          >
            {korisnik ? (korisnik.ime || korisnik.email)[0].toUpperCase() : <I.Korisnik style={{ width: 26, height: 26 }} />}
          </button>
        </div>
      </header>

      {meni && (
        <>
          <div className="zavjesa" onClick={zatvori} />
          <nav className="meni" onClick={(e) => e.target.closest('a,button.stavka') && zatvori()}>
            <div className="traka" style={{ padding: '0 6px' }}>
              <span className="logo"><I.LogoZnak className="logo-znak" /><span>baza<b>{SRBIJA ? 'delova' : 'dijelova'}</b></span></span>
              <button className="ikona-dugme" onClick={zatvori} aria-label="Zatvori"><I.Zatvori /></button>
            </div>
            <Link replace to="/"><I.Kuca width="20" />Početna</Link>
            <Link replace to="/dijelovi"><I.Lupa width="20" />Dijelovi</Link>
            <Link replace to="/vozila"><I.Auto width="20" />Vozila</Link>
            <Link replace to="/tockovi/felne"><I.Tocak width="20" />Točkovi</Link>
            <Link replace to="/trazim"><I.Poruka width="20" />Tražim dio</Link>
            <Link replace to="/otpadi"><I.Lokacija width="20" />Otpadi</Link>
            <Link replace to="/sacuvano"><I.Zastavica width="20" />Sačuvano ({sacuvano.length})</Link>
            {korisnik?.provjera==='odobren' && <Link replace to="/korpa"><I.Korpa width="20" />Korpa ({korpa.length})</Link>}
            <InstalirajStavka onKlik={() => setTimeout(zatvori, 0)} />
            <hr />
            {korisnik ? (
              <>
                <div className="meni-naslov">{korisnik.ime || korisnik.email}</div>
                {korisnik.uloga === 'kupac' && <Link replace to="/moj-nalog"><I.Lista width="20" />Moje narudžbe i upiti</Link>}
                {korisnik.uloga === 'otpad' && <Link replace to="/panel/narudzbe"><I.Lista width="20" />Primljene narudžbe</Link>}
                {korisnik.uloga === 'otpad' && korisnik.provjera==='odobren' && <Link replace to="/moj-nalog"><I.Lista width="20" />Moje kupovine i upiti</Link>}
                {korisnik.uloga === 'otpad' && <Link replace to="/panel"><I.Postavke width="20" />Panel otpada</Link>}
                {korisnik.uloga === 'admin' && <Link replace to="/admin"><I.Postavke width="20" />Administracija</Link>}
                <button className="stavka" onClick={async () => { if (await odjava()) nav('/'); }}><I.Izlaz width="20" />Odjava</button>
              </>
            ) : (
              <>
                <Link replace to="/prijava"><I.Korisnik width="20" />Prijava</Link>
                <Link replace to="/za-otpade"><I.Upload width="20" />Za otpade</Link>
              </>
            )}
            {korisnik?.mozeDemo && <DemoPrijava key={korisnik.id} kompaktno onGotovo={zatvori} />}
          </nav>
        </>
      )}
    </>
  );
}
