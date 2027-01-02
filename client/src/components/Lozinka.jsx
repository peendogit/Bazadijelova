import { useId, useState } from 'react';

export default function Lozinka({ oznaka, ...props }) {
  const id = useId();
  const [vidljiva, prikazi] = useState(false);
  const naziv = props.name === 'pin' ? 'PIN' : props.name === 'potvrda' ? 'potvrdu lozinke' : 'lozinku';
  return <>
    <label className="oznaka" htmlFor={id}>{oznaka}</label>
    <div className="polje-lozinke">
      <input {...props} id={id} className="unos" type={vidljiva ? 'text' : 'password'}
        autoCapitalize="none" spellCheck={false} autoCorrect="off" />
      <button type="button" disabled={props.disabled} aria-controls={id}
        aria-label={(vidljiva ? 'Sakrij ' : 'Prikaži ') + naziv}
        onMouseDown={e => e.preventDefault()} onClick={() => prikazi(v => !v)}>
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/>
          <circle cx="12" cy="12" r="3"/>
          {vidljiva && <path d="M3 3l18 18"/>}
        </svg>
      </button>
    </div>
  </>;
}
