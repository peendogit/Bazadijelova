// Stabilna numeracija po SERIAL ključu. Ne resetovati sekvencu nakon brisanja.
const slova = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const znakovi = slova + '23456789';
const max = 2147483647;
// Korak 1000003 i njegov modularni inverz za svaki blok dužine.
const blokovi = [3180067n, 398176363n, 11663793115n].map((inverz, i) => {
  const n = i + 5;
  return { n, inverz, broj: 31**n - 23**n - 8**n };
});

// Broj završetaka koji daju i slovo i cifru nakon odabira znaka.
function ostatak(n, slovo, cifra) {
  return 31**n - (cifra ? 0 : 23**n) - (slovo ? 0 : 8**n);
}

export function internetId(id) {
  let red = Number(id) - 1;
  if (!Number.isInteger(red) || red < 0 || red >= max) throw new RangeError('Nevažeći broj oglasa');
  for (const {n, broj} of blokovi) {
    if (red >= broj) { red -= broj; continue; }
    let rang = Number((BigInt(red) * 1000003n + 8273941n) % BigInt(broj));
    let kod = '', slovo = false, cifra = false;
    while (kod.length < n) {
      for (const znak of znakovi) {
        const s = slova.includes(znak);
        const velicina = ostatak(n - kod.length - 1, slovo || s, cifra || !s);
        if (rang >= velicina) { rang -= velicina; continue; }
        kod += znak;
        slovo ||= s;
        cifra ||= !s;
        break;
      }
    }
    return kod;
  }
}

export function brojOglasa(unos) {
  const tekst = String(unos).trim();
  if (!/^[a-zA-Z2-9]{5,7}$/.test(tekst)) return null;
  const kod = tekst.toUpperCase();
  let pocetak = 1, rang = 0, slovo = false, cifra = false;
  for (const {n, broj, inverz} of blokovi) {
    if (n !== kod.length) { pocetak += broj; continue; }
    for (let i = 0; i < n; i++) {
      if (!znakovi.includes(kod[i])) return null;
      for (const znak of znakovi) {
        const s = slova.includes(znak);
        if (znak === kod[i]) { slovo ||= s; cifra ||= !s; break; }
        rang += ostatak(n - i - 1, slovo || s, cifra || !s);
      }
    }
    if (!slovo || !cifra) return null;
    const id = pocetak + Number(BigInt(rang + broj - 8273941) * inverz % BigInt(broj));
    return id <= max ? id : null;
  }
}
