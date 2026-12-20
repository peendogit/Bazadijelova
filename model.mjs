// Isti oblik upita u prijedlozima i javnoj pretrazi.
export function upitModela(tekst) {
  return String(tekst).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'dj').replace(/\s+/g, ' ')
    .replace(/^vw(?= |$)/, 'volkswagen')
    .replace(/^(mb|mercedes benz)(?= |$)/, 'mercedes-benz');
}
