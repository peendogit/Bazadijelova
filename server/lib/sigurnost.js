import { rateLimit } from 'express-rate-limit';

export function zaglavlja(req, res, next) {
  res.set({
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "frame-ancestors 'self'",
  });
  next();
}

function ogranicenje(limit, opcije = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000, limit,
    standardHeaders: 'draft-7', legacyHeaders: false,
    message: { greska: 'Previše pokušaja. Sačekajte prije ponovnog pokušaja.' },
    ...opcije,
  });
}

export function postaviZastitu(app) {
  app.disable('x-powered-by');
  app.use(zaglavlja);
  // Kolačić je samo za aplikaciju istog porijekla. Uvoz koristi zaseban API ključ.
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (/^\/uvoz(?:\/|$)/i.test(req.path) && req.get('X-Api-Key')) return next();
    const origin = req.get('Origin');
    const site = req.get('Sec-Fetch-Site');
    if ((origin && origin !== req.protocol + '://' + req.get('host')) ||
        (site && site !== 'same-origin' && site !== 'none') ||
        (req.headers.cookie && req.get('X-BD-App') !== '1')) {
      return res.status(403).json({ greska: 'Nedozvoljen zahtjev.' });
    }
    next();
  });
}

// Neuspjehe brojimo odvojeno za mrežnu adresu i za nalog.
export const prijave = [
  ogranicenje(10, { skipSuccessfulRequests: true }),
  ogranicenje(10, {
    skipSuccessfulRequests: true,
    keyGenerator: req => typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 320) : '',
  }),
];
export const registracije = ogranicenje(5);
export const upiti = ogranicenje(30);
export const narudzbe = ogranicenje(15);
export const izborNabavke = ogranicenje(15);
export const razgovoriNabavke = ogranicenje(90);
