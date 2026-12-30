// Pogled sprijeda i odozgo. Svi sklopovi dijele iste ose i isti obris.
const stakla='M100 119 Q123 75 187 47 Q234 47 309 86 L241 161 Q200 139 100 119 Z M269 151 L322 88 374 68 371 110 Z M383 65 L407 62 449 79 383 105 Z';
const prednja='M17 180 Q35 144 100 119 Q201 139 241 161 L220 178 Q154 193 147 262 L121 268 Q41 254 13 222 L13 198 Z';
const zadnja='M400 61 L424 54 Q459 60 483 81 L489 143 470 154 Q469 101 418 125 L392 112 455 79Z';
const vrata='M246 164 318 84 377 61 371 194 250 238 243 201Z M378 62 408 57 456 79 446 113 Q392 113 384 189 L372 193Z';
const tockovi=[[56,184],[191,232],[307,91],[429,143]];

function Tocak({x,y,kocnica}) {
  return <g transform={`translate(${x} ${y}) matrix(.81 -.3 0 1 0 0)`}>
    <circle r={kocnica?31:44} fill={kocnica?'#2679d5':'#eef3f8'}/>
    <circle r={kocnica?12:30} fill="white"/>
    {kocnica ? <path d="M12 -31 Q40 -28 32 9 L18 7 15 -12Z" fill="#103f89"/> :
      <><path d="M0-29V29M-26-14 26 14M-26 14 26-14"/><circle r="8" fill="white"/></>}
  </g>;
}

export function OsnovaAuta() {
  return <svg width="0" height="0" style={{position:'absolute'}} aria-hidden="true">
    <defs>
      <g id="obris-auta" stroke="#7794ad" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" fill="none">
        <g opacity=".4">{tockovi.filter((_,i)=>i%2===0).map(([x,y])=><Tocak key={x} x={x} y={y}/>)}</g>
        <path fill="#f5f9fc" d="M13 222 Q8 194 23 169 Q40 142 99 118 Q141 61 195 40 Q252 15 316 12 Q380 15 425 53 Q481 65 486 89 L490 143 471 154 C474 78 387 110 386 190 L235 247 C237 165 149 189 147 263 L121 268 Q43 255 13 222Z"/>
        <path d="M190 43 Q259 46 318 83 Q391 48 425 53 M101 118 Q150 122 244 158 L471 72 M245 158 Q175 209 137 221 Q71 213 17 181"/>
        <path d={stakla} fill="#e1ecf5"/>
        <path d={vrata} strokeWidth="2"/>
        <path d="M339 138l19-7m50-20 19-7M252 223 379 176 M40 164 109 128 M130 200 223 159 M481 86l-28 12 4 13 29-10 M30 207l78 28-3 14-77-28Z"/>
        <path fill="#e1ecf5" d="M111 210l35 3 34-22-43 4Z M23 175l42 16-16-17-20-7Z M274 146q8-21-18-17l-10 9 6 11 26 3Z"/>
        <path d="M62 199l37 12-7 9-25-9Z M306 95 248 159 M21 224 Q67 248 131 257"/>
        {tockovi.filter((_,i)=>i%2===1).map(([x,y])=><Tocak key={x} x={x} y={y}/>)}
      </g>
      <g id="sjediste">
        <path d="M0 0 37-14 78 2 42 17Z" fill="#68b7ff"/>
        <path d="M42 17 78 2v12L43 30 0 13V0Z"/>
        <path d="M37-14 47-65Q50-72 61-67L91-55 78 2Z"/>
        <path d="M78 2 91-55 99-51 86 8Z" fill="#12498d"/>
        <path d="M58-67l2-16 22 8-2 16Z" fill="#6ebeff"/>
      </g>
      <g id="kutija">
        <path d="M0 0 40-15 80 0 40 16Z" fill="#7cc3ff"/>
        <path d="M0 0V36L40 54V16Z"/><path d="M40 16 80 0V38L40 54Z" fill="#1152a1"/>
      </g>
      <g id="amortizer">
        <path d="M0 0 9 62" strokeWidth="11"/>
        <path d="M-14 0 14-5-11 11 15 6-9 22 17 17-7 33 19 28-5 44 21 39" strokeWidth="6" fill="none"/>
      </g>
    </defs>
  </svg>;
}

const sklopovi={
  airbag:<>
    {[[184,104,28],[254,139,27],[326,110,18],[274,64,17]].map(([x,y,r])=>
      <g key={x}><circle cx={x} cy={y} r={r}/><path d={`M${x-r*.65} ${y}q0 ${-r*.6} ${r*.65} ${-r*.65}`} stroke="white" fill="none"/></g>)}
    <path d="M312 87q3-18 71-34l20 7-76 34Z"/>
  </>,
  senzori:<>
    <path d="M29 206 128 240 262 132 391 80 473 97" strokeWidth="5" fill="none"/>
    {[[29,206],[80,224],[128,240],[262,132],[391,80],[473,97]].map(([x,y])=>
      <circle key={x} cx={x} cy={y} r="11" strokeWidth="4" stroke="white"/>)}
  </>,
  moduli:<>
    <use href="#kutija" x="127" y="135"/>
    <path d="M140 134h13m-6-6v12m34-6h13" strokeWidth="5"/>
    <path d="M143 163h16m-8-8v16" stroke="white" strokeWidth="4"/>
    <use href="#kutija" transform="translate(203 108) scale(.63)"/>
    <use href="#kutija" transform="translate(297 133) scale(.68)"/>
  </>,
  enterijer:<>{[[267,100],[321,126],[176,136],[230,162]].map(([x,y])=><use href="#sjediste" key={x} x={x} y={y}/>)}</>,
  gorivo:<>
    <path d="M102 163 173 193 337 127 403 148 425 84" strokeWidth="8" fill="none"/>
    <use href="#kutija" transform="translate(299 122) scale(1.3 .8)"/>
    <ellipse cx="346" cy="117" rx="14" ry="8"/>
    <circle cx="425" cy="84" r="10"/>
  </>,
  grijanje:<>
    <path d="M72 142 160 175V224L72 190Z"/>
    {[0,1,2,3,4].map(i=><path key={i} d={`M77 ${151+8*i}l78 29`} stroke="#aadaff"/>)}
    <path d="M155 174 199 127 255 149 212 200 160 217" fill="none" strokeWidth="8"/>
    <use href="#kutija" transform="translate(155 104) scale(.85)"/>
  </>,
  instrumenti:<>
    <path d="M145 101 185 89 294 133 256 160 143 118Z"/>
    <path d="M226 134q16-49 51 1l-13 13Z"/>
    <circle cx="243" cy="127" r="8" fill="#fff"/><circle cx="260" cy="133" r="8" fill="#fff"/>
    <path d="M181 111l27 10v16l-27-10Z" fill="#85d0ff"/>
  </>,
  izduv:<>
    <path d="M95 146l-10 23 35 29 76 12 88-42 69-18 65-28 31 15 36-15M114 156l-8 21 14 21m16-34-16 34" fill="none" strokeWidth="10"/>
    <path d="M196 198 246 174 263 190 211 215Z M338 141 397 112 423 129 357 164Z"/>
  </>,
  naprijed:<><path d={prednja} fillOpacity=".68"/><path d="M20 175 135 210 173 193M35 164 109 128 220 161 135 205" fill="none"/></>,
  nazad:<><path d={zadnja}/><path d="M325 22 382 28 445 66 407 76Z" fill="#72baff"/><path d="M456 95 484 86V104L453 113Z" fill="#bce2ff"/></>,
  karoserija:<path d="M186 42Q253 15 316 12L398 43 323 76Q262 46 186 42Z M242 229 389 173 385 191 234 247Z M448 75 484 84 478 111 444 117Z"/>,
  kocnice:<>{tockovi.map(([x,y])=><Tocak key={x} x={x} y={y} kocnica/>)}</>,
  pogon:<>
    <path d="M54 185 192 233M306 91 429 143M126 210 363 118" strokeWidth="10" fill="none"/>
    <path d="M121 173 151 161 213 184 201 208 155 221 117 200Z"/>
    <path d="M121 173 166 193 213 184 151 161Z" fill="#7cc3ff"/>
    <circle cx="363" cy="118" r="17"/>
  </>,
  motor:<>
    <use href="#kutija" transform="translate(81 141) scale(1.4 1.2)"/>
    <path d="M80 143 127 117 194 139 139 164Z" fill="#53acff"/>
    <path d="M104 139l48 16m-37-22 48 16m-37-22 48 16" stroke="#dbf5ff" strokeWidth="5"/>
    <path d="M97 170v22l15 7v-24m14 6v22l10 5v-23" fill="none" strokeWidth="7"/>
  </>,
  pranje:<path d="M119 119 183 81M179 140 244 104M129 111l-4-26m66 48-2-28M29 173l36 13m53 22 48-12" strokeWidth="9" fill="none"/>,
  prozori:<path d={stakla} fillOpacity=".8"/>,
  retrovizori:<path d="M269 146q14-30-23-25l-17 12 11 19 37 5 11-6Z M119 92 85 79Q59 82 71 103L106 115Z"/>,
  sasija:<path d="M46 172 362 54 379 61 65 180Z M145 221 456 99 469 110 158 235Z M96 152 207 196 191 203 80 159Z M272 85 381 129 361 137 250 94Z M384 86 490 125V108L390 72Z"/>,
  volan:<>
    <path d="M160 210 225 151 261 144M186 194l16 14m-27-8 15 15" strokeWidth="10" fill="none"/>
    <g transform="translate(260 140) rotate(-20)"><ellipse rx="31" ry="26" fill="none" strokeWidth="9"/><path d="M-30-4 0 4 30-4M0 4V26" strokeWidth="7" fill="none"/><circle r="9"/></g>
  </>,
  vrata:<><path d={vrata} fillOpacity=".75"/><path d="M266 150 322 91 367 73 364 111Z M388 70 408 65 443 79 386 103Z" fill="#deefff"/><path d="M335 140l24-9m49-20 19-7" stroke="white" strokeWidth="5"/></>,
  ostalo:<path d="M221 37 330 75 318 84 206 41Z M295 17 400 52 385 60 276 21Z M329 27 303 3 319 30Z"/>
};
for(const [id,x,y] of [['prednji',56,184],['zadnji',307,91]]) {
  sklopovi[id]=<g transform={`translate(${x} ${y})`}>
    <path d="M0 0 64 9 135 50 69 39Z M1 0 69 39 135 50" strokeWidth="9" fill="none"/>
    <use href="#amortizer" x="-7" y="-60"/><use href="#amortizer" x="126" y="-12"/>
    <circle r="13"/><circle cx="135" cy="50" r="13"/>
  </g>;
}

export default function Silueta({grupa}) {
  return <svg className="crtez-grupe" viewBox="0 0 505 288" aria-hidden="true">
    <use href="#obris-auta"/>
    <g fill="#2386e8" stroke="#0752a1" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">{sklopovi[grupa]}</g>
  </svg>;
}
