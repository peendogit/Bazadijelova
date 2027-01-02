const dvije = n => String(n).padStart(2, '0');

export function prikaziDatum(vrijednost, vrijeme = false) {
  if (vrijednost == null || vrijednost === '') return '—';
  // Kalendarski datum bez vremena ne smije se pomjeriti u prethodni dan.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(vrijednost) ? vrijednost + 'T00:00:00' : vrijednost);
  if (Number.isNaN(d.getTime())) return '—';
  const datum = `${dvije(d.getDate())}.${dvije(d.getMonth()+1)}.${String(d.getFullYear()).padStart(4, '0')}`;
  if (!vrijeme) return datum;
  const sat = `${dvije(d.getHours())}:${dvije(d.getMinutes())}`;
  return datum + ' ' + sat + (vrijeme === 'sekunde' ? ':' + dvije(d.getSeconds()) : '');
}

export function datumZaApi(unos) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})\.?$/.exec(unos.trim());
  if (!m || m[3] === '0000') return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}
