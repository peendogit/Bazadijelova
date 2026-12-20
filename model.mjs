// Isti oblik upita u prijedlozima i javnoj pretrazi.
export function upitModela(tekst) {
  return String(tekst).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'dj').replace(/\s+/g, ' ')
    .replace(/^vw(?= |$)/, 'volkswagen')
    .replace(/^(mb|mercedes benz)(?= |$)/, 'mercedes-benz');
}

// Uvoz može imati precizniji raspon za pojedinu izvedbu od kataloga.
export function nazivVozila(d) {
  const izvor = d.spec?.vozilo || d.vozilo_izvora || '';
  const raspon = /\(\d{2,4}\s*[-–—]\s*\d{0,4}\)/;
  let model = raspon.test(izvor) ? izvor : d.generacija || d.model || izvor || '';
  if (model && d.od_god && !raspon.test(model)) model += ' (' + d.od_god + '–' + (d.do_god || '') + ')';
  if (!d.marka && !model) return d.vozilo || '';
  if (d.marka && upitModela(model).startsWith(upitModela(d.marka) + ' ')) return model;
  return [d.marka, model].filter(Boolean).join(' ');
}

export function litre(ccm) {
  const n = Number(ccm);
  return Number.isFinite(n) && n > 0 ? (Math.round(n / 100) / 10).toFixed(1) : '';
}
