export function lokacija(o) {
  return o.mapa_link ?? (o.lat != null && o.lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}` : '');
}
