// Ne treba baza ni npm paketi: ocjena brzine odgovora otpada i provjera polja generacije iz admina.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ocjenaOdgovora, poredaj, SPORO_SATI, NE_JAVLJA_SATI } from '../lib/upiti-admin.js';
import { poljaGeneracije, naziv } from '../lib/katalog-admin.js';

const SAD = Date.parse('2026-12-22T12:00:00Z');
const prijeSati = (h) => new Date(SAD - h * 36e5).toISOString();

test('Ocjena otpada po upitima i brzini odgovora', () => {
  assert.equal(SPORO_SATI, 24);
  assert.equal(NE_JAVLJA_SATI, 72);
  assert.equal(ocjenaOdgovora({ upita_30d: 0, neodgovorenih: 0 }, SAD), 'nema');
  assert.equal(ocjenaOdgovora({ upita_30d: 5, odgovorenih_30d: 5, prosjek_min: 40, neodgovorenih: 0 }, SAD), 'dobro');
  // prosjek preko 24 h
  assert.equal(ocjenaOdgovora({ upita_30d: 4, odgovorenih_30d: 4, prosjek_min: 26 * 60, neodgovorenih: 0 }, SAD), 'sporo');
  // brz prosjek, ali jedan upit čeka 30 h
  assert.equal(ocjenaOdgovora({ upita_30d: 4, odgovorenih_30d: 3, prosjek_min: 30, neodgovorenih: 1, najstariji_neodgovoren: prijeSati(30) }, SAD), 'sporo');
  // upit čeka 5 h: još nije sporo
  assert.equal(ocjenaOdgovora({ upita_30d: 4, odgovorenih_30d: 3, prosjek_min: 30, neodgovorenih: 1, najstariji_neodgovoren: prijeSati(5) }, SAD), 'dobro');
  // čeka 4 dana i odgovorio na manje od pola: ne javlja se
  assert.equal(ocjenaOdgovora({ upita_30d: 3, odgovorenih_30d: 1, prosjek_min: 60, neodgovorenih: 2, najstariji_neodgovoren: prijeSati(96) }, SAD), 'ne_javlja');
  // čeka 4 dana, ali odgovara na većinu: sporo, ne "ne javlja se"
  assert.equal(ocjenaOdgovora({ upita_30d: 10, odgovorenih_30d: 9, prosjek_min: 60, neodgovorenih: 1, najstariji_neodgovoren: prijeSati(96) }, SAD), 'sporo');
  // stari neodgovoreni upit, a u zadnjih 30 dana ništa
  assert.equal(ocjenaOdgovora({ upita_30d: 0, neodgovorenih: 1, najstariji_neodgovoren: prijeSati(24 * 40) }, SAD), 'ne_javlja');
});

test('Najlošiji otpadi su na vrhu', () => {
  const r = poredaj([
    { naziv: 'A', ocjena: 'dobro', upita_30d: 9 },
    { naziv: 'B', ocjena: 'nema', upita_30d: 0 },
    { naziv: 'C', ocjena: 'sporo', upita_30d: 2, neodgovorenih: 1 },
    { naziv: 'D', ocjena: 'ne_javlja', upita_30d: 1, neodgovorenih: 1 },
    { naziv: 'E', ocjena: 'sporo', upita_30d: 2, neodgovorenih: 3 },
  ]);
  assert.deepEqual(r.map((x) => x.naziv), ['D', 'E', 'C', 'A', 'B']);
});

test('Polja generacije iz admina', () => {
  const p = poljaGeneracije({ naziv: '  Golf  VII facelift ', kod: ' 5G ', od_god: '2017', do_god: '', nazivi_izvora: 'Golf 7, Golf 7 , ,Golf VII', provjeriti: true });
  assert.deepEqual(p, { naziv: 'Golf VII facelift', kod: '5G', od_god: 2017, do_god: null, nazivi_izvora: ['Golf 7', 'Golf VII'], provjeriti: true });
  assert.deepEqual(poljaGeneracije({ naziv: 'E W212', od_god: 2009, do_god: 2016, nazivi_izvora: ['E W212'] }).nazivi_izvora, ['E W212']);
  assert.throws(() => poljaGeneracije({ naziv: 'X', od_god: 2017, do_god: 2012 }), { status: 400 });
  assert.throws(() => poljaGeneracije({ naziv: 'X' }), /godinu od/);
  assert.throws(() => poljaGeneracije({ naziv: 'X', od_god: '20a5' }), { status: 400 });
  assert.throws(() => poljaGeneracije({ naziv: 'X', od_god: 1850 }), { status: 400 });
  assert.throws(() => poljaGeneracije({ naziv: '', od_god: 2010 }), { status: 400 });
  assert.throws(() => naziv('---'), { status: 400 });
  assert.equal(naziv(' Volkswagen '), 'Volkswagen');
});
