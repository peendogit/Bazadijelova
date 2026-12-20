// Bijektivna baza 36. Sve dužine i sve oznake, uključujući početnu nulu, su jedinstvene.
const znakovi = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const baza = BigInt(znakovi.length);

// Preskoči sve oznake kraće od pet znakova.
const pomak = 36 + 36**2 + 36**3 + 36**4;

export function internetId(id) {
  let n = BigInt(id);
  if (n < 1n) throw new RangeError('Nevažeći broj oglasa');
  n += BigInt(pomak);
  let rezultat = '';
  while (n) {
    n--;
    rezultat = znakovi[Number(n % baza)] + rezultat;
    n /= baza;
  }
  return rezultat;
}

export function brojOglasa(unos) {
  const kod = String(unos).trim();
  // Postojeći ključ u PostgreSQL-u je pozitivan INTEGER (najviše šest znakova).
  if (!/^[a-zA-Z0-9]{5,6}$/.test(kod)) return null;
  let n = 0;
  for (const znak of kod.toUpperCase()) n = n * znakovi.length + znakovi.indexOf(znak) + 1;
  n -= pomak;
  return n <= 2147483647 ? n : null;
}
