// Univerzalni bočni profil. Prednji kraj je lijevo.
const obris='M20 166 Q13 163 15 146 L21 137 24 116 Q28 105 50 100 L141 85 214 39 Q232 29 261 29 L333 29 Q364 30 389 45 L452 83 505 96 Q517 99 518 114 L521 140 Q530 151 521 164 L474 170 A51 51 0 0 0 372 170 H166 A51 51 0 0 0 64 170 Z';
const prozori='M163 85 222 48 Q236 40 259 40 H280 V85 Z M292 40 H332 Q356 41 380 55 L427 84 292 85 Z';
const vrata='M160 94 H281 V158 H174 L160 122 Z M290 94 H410 L408 110 Q369 117 362 158 H290 Z';
const naprijed='M20 166 Q13 163 15 146 L21 137 24 116 Q28 105 50 100 L141 85 151 95 151 131 Q125 106 93 120 Q63 134 64 170 Z';
const nazad='M433 84 452 83 505 96 Q517 99 518 114 L521 140 Q530 151 521 164 L474 170 Q473 118 422 118 Z';
const zone={
  airbag:'M184 82 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0 M229 41 H351 V51 H229Z M315 81 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0',
  senzori:'M25 134h18v17H25z M122 99h18v17h-18z M367 99h18v17h-18z M498 134h18v17h-18z',
  moduli:'M150 92h40v24h-40z M236 121h58v27h-58z M436 95h34v20h-34z',
  enterijer:'M178 91 228 52 H351 L391 90 352 151 H190 Z',
  gorivo:'M310 129h57l-6 26h-51z M310 143H143V136H310Z',
  grijanje:'M43 111h16v45H43z M155 94h37v29h-37z M56 112l100-10v7L56 119z',
  instrumenti:'M153 87H211L204 107H151Z M238 103h26v21h-26z',
  izduv:'M123 131h12l40 27h191l22-18h72l14 16h45v7h-49l-14-15h-64l-22 18H172z M285 151h59v21h-59z',
  naprijed,nazad,vrata,prozori,
  karoserija:'M141 85 214 39 Q232 29 261 29 H333 Q364 30 389 45 L452 83 431 84 380 54 Q356 41 332 40 H259 Q236 40 222 48 L163 85 Z M168 159H370V170H168Z',
  kocnice:'M96 169a19 19 0 1 0 38 0a19 19 0 1 0 -38 0 M404 169a19 19 0 1 0 38 0a19 19 0 1 0 -38 0',
  pogon:'M132 118h35l23 16v16h-39l-19-12z M190 137h227v7H190z M410 139l10 32h10l-9-32z M148 134l-30 39-9-5 30-40z',
  motor:'M64 102h12V92h51v9h13v29h-13l-6 12H82l-9-12H64Z',
  pranje:'M139 81l66-43 5 6-66 44z M27 113l35-6-4 13-33 5z',
  prednji:'M88 114h19l16 49 48-21 5 12-57 28-14-10z M72 163h70v11H72Z',
  retrovizori:'M165 85q-9-20 5-20h16q10 0 5 17l-11 5 7 10h-9z',
  sasija:'M48 151H487V165H48z M481 159h55v11h-55z',
  volan:'M179 97l16-23 8 6-16 23 20 38-8 5-22-42z M173 133h12v17h-12z',
  zadnji:'M396 108h17l16 53h44v12h-57l-39-23 6-11 29 15z',
  ostalo:obris
};

export default function Silueta({grupa}) {
  return <svg viewBox="0 0 540 230" fill="none" stroke="#899db4" strokeWidth="3" strokeLinejoin="round" aria-hidden="true">
    <path d={obris} fill="#fff"/>
    <path d={prozori} fill="#edf3f9"/>
    <path d={vrata} stroke="#c6d2de" strokeWidth="2"/>
    <path d="M254 104h15m113 0h14M25 123l30-5 9-12-34 6m485 0-30-7 6 12 27 5" strokeLinecap="round"/>
    {[115,423].map(x=><g key={x}><circle cx={x} cy="169" r="42" fill="#f5f8fb" strokeWidth="5"/>
      <circle cx={x} cy="169" r="23" fill="white"/></g>)}
    <path key={grupa} d={zone[grupa]} fill="#237ada" fillOpacity=".72" stroke="#155ca5" strokeWidth="2.5"/>
  </svg>;
}
