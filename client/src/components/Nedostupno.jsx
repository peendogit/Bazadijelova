export default function Nedostupno() {
  return <section className="nedostupno">
    <svg aria-hidden="true" width="124" height="80" viewBox="0 0 124 80" fill="none">
      <circle cx="62" cy="40" r="40" fill="var(--plava-svijetla)"/>
      <g stroke="var(--plava)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M10 61h104M29 35h-6m72 0h6"/>
        <path fill="white" d="M26 46q0-4 6-9l6-15q1-3 6-3h36q5 0 6 3l6 15q6 5 6 9v12q0 3-3 3h-7q-3 0-3-3v-3H39v3q0 3-3 3h-7q-3 0-3-3z"/>
        <path fill="#d5e7fa" d="M32 37h60l-6-15q-1-3-6-3H44q-5 0-6 3z"/>
        <path d="m34 44 9 2m9 2h20m9-2 9-2"/>
      </g>
      <circle cx="94" cy="53" r="14" fill="var(--narandzasta)" stroke="white" strokeWidth="3"/>
      <path d="M94 46v8m0 5v.1" stroke="#442b00" strokeWidth="3" strokeLinecap="round"/>
    </svg>
    <div role="alert">
      <h2>Učitavanje nije uspjelo</h2>
      <p>Provjeri internet vezu i pokušaj ponovo.</p>
    </div>
    <button type="button" className="dugme" onClick={()=>location.reload()}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 10a8 8 0 1 0 0 5M20 4v6h-6"/>
      </svg>
      Pokušaj ponovo
    </button>
    {location.pathname !== '/' && <a href="/">Na početnu</a>}
  </section>;
}
