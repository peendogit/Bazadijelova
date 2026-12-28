export function mapaLink(link) {
  if (typeof link !== 'string' || link.length > 2048) return null;
  try {
    const u = new URL(link);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    const h = u.hostname;
    if (['maps.app.goo.gl', 'maps.apple.com', 'www.openstreetmap.org', 'openstreetmap.org'].includes(h)
      || (h === 'goo.gl' && u.pathname.startsWith('/maps/'))
      || (/^(?:(?:www|maps)\.)?google\.(?:com|ba|rs|hr|me|de|at|si|co\.uk)$/.test(h)
        && (h.startsWith('maps.') || /^\/maps(?:\/|$)/.test(u.pathname)))) return u.href;
  } catch { /* Neispravan URL */ }
  return null;
}
