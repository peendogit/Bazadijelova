// Stalni ključevi otpada i oglasa. Ne resetovati SERIAL sekvence.
const max = 2147483647;
const slova = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function provjeri(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new RangeError('Nevažeći ID');
  return n;
}

// Kao oznake kolona u tabeli, počevši od AA umjesto A.
export function prefiksOtpada(id) {
  let n = provjeri(id) + 26;
  let kod = '';
  while (n > 0) {
    n--;
    kod = slova[n % 26] + kod;
    n = Math.floor(n / 26);
  }
  return kod;
}

export function internetId(id, otpadId) {
  return prefiksOtpada(otpadId) + '-' + String(provjeri(id)).padStart(5, '0');
}

export function procitajInternetId(unos) {
  const spoj = /^([a-z]{2,7})\s*[-–—]\s*(\d{5}|[1-9]\d{5,9})$/i.exec(String(unos).trim());
  if (!spoj) return null;
  const id = Number(spoj[2]);
  let n = 0;
  for (const znak of spoj[1].toUpperCase()) n = n * 26 + slova.indexOf(znak) + 1;
  const otpadId = n - 26;
  return id > 0 && id <= max && otpadId <= max ? { id, otpadId } : null;
}
