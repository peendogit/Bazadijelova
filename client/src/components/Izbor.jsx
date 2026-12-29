import useOem from './useOem.js';
import { useId, useState } from 'react';

export const normalno = s => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g,'dj');
export const lista = values => [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,'bs',{numeric:true}));

export default function Izbor({ naziv, primjer, value, izbor, promjena, ponistiv = false, oem = false, filtrirano = false, samoIzbor = false, normalizuj = normalno, required, maxLength }) {
  const id = useId();
  const [otvoren, otvori] = useState(false);
  const [indeks, oznaci] = useState(-1);
  const brojevi = useOem(oem && otvoren ? value : '');
  const [unos, upisi] = useState(null);
  const tekst = samoIzbor ? unos ?? '' : value;
  const trazeno = normalizuj(tekst);
  const stavke = oem ? brojevi : filtrirano ? izbor : izbor.filter(x => normalizuj(x).includes(trazeno));
  const vidi = otvoren && stavke.length > 0;
  function izaberi(x) {
    upisi(null);
    promjena(x, true);
    otvori(false);
    oznaci(-1);
  }
  function tastatura(e) {
    if (e.key === 'Escape' && otvoren) {
      upisi(null);
      oznaci(-1);
      e.preventDefault();
      otvori(false);
    } else if (e.key === 'Enter' && vidi && stavke[indeks]) {
      e.preventDefault();
      izaberi(stavke[indeks]);
    } else if (e.key === 'Enter' && samoIzbor && unos) {
      e.preventDefault();
      if (stavke.length) izaberi(stavke[0]);
    } else if (['ArrowDown','ArrowUp'].includes(e.key) && stavke.length) {
      e.preventDefault();
      otvori(true);
      const i = e.key === 'ArrowDown' ? (indeks+1)%stavke.length : indeks <= 0 ? stavke.length-1 : indeks-1;
      oznaci(i);
      requestAnimationFrame(() => document.getElementById(id+i)?.scrollIntoView({block:'nearest'}));
    }
  }
  return <div className="bd-izbor">
    <label htmlFor={id+'-unos'}>{naziv}</label>
    <div className={ponistiv ? 'bd-ponistiv' : undefined}>
      <input id={id+'-unos'} className="unos" type="search" required={required} maxLength={maxLength} placeholder={primjer} autoComplete="off"
        role="combobox" aria-autocomplete="list" aria-expanded={vidi} aria-controls={vidi ? id : undefined}
        aria-activedescendant={vidi && stavke[indeks] ? id+indeks : undefined}
        value={unos ?? value} onFocus={e => { e.target.select(); otvori(true); }} onClick={() => otvori(true)}
        onBlur={() => { upisi(null); otvori(false); oznaci(-1); }} onKeyDown={tastatura}
        onChange={e => {
          const v = e.target.value;
          if (samoIzbor) {
            upisi(v);
            const tacno = izbor.find(x => normalizuj(x) === normalizuj(v));
            if (!v || tacno) promjena(tacno || '');
          } else promjena(v);
          otvori(true);
          oznaci(-1);
        }} />
      {ponistiv && (unos ?? value) && (
        <button type="button" className="bd-ponisti" aria-label={'Poništi izbor za ' + naziv}
          onMouseDown={e => e.preventDefault()} onClick={() => izaberi('')}>×</button>
      )}
    </div>
    {vidi && <div className="bd-opcije" role="listbox" id={id} aria-label={naziv}>
      {stavke.map((x,i) => <div role="option" id={id+i} aria-selected={indeks===i} key={x}
        onMouseDown={e => e.preventDefault()} onClick={() => izaberi(x)}>{x}</div>)}
    </div>}
  </div>;
}
