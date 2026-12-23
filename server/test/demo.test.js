import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { pool } from '../db/index.js';
import { provjeriKonfiguraciju, uloga } from '../lib/auth.js';
import { postaviZastitu, prijave, registracije, upiti, narudzbe } from '../lib/sigurnost.js';
import auth from '../routes/auth.js';
import admin from '../routes/admin.js';

async function lokalno(t, app) {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  return (path, { body, cookie, ip = '192.0.2.1', method, origin } = {}) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: method || (body ? 'POST' : 'GET'), body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'X-BD-App': '1', 'X-Forwarded-For': ip,
        ...(cookie && { cookie }), ...(origin && { origin }) }
    });
}

test('Produkcijska konfiguracija, prijava, prava pristupa i odjava', async t => {
  const env = process.env;
  process.env = { ...env, ADMIN_EMAIL: 'admin@example.org', DEMO_PRIJAVA: '1', NODE_ENV: 'production', JWT_SECRET: '' };
  t.after(() => { process.env = env; });
  assert.throws(provjeriKonfiguraciju, /JWT_SECRET/);
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  const lozinka = randomBytes(24).toString('hex');
  const hash = await bcrypt.hash(lozinka, 4);
  await db.exec("INSERT INTO otpadi(naziv,slug,odobren) VALUES ('Test','test',true),('Drugi','drugi',true)");
  await db.query(`INSERT INTO korisnici(email,lozinka_hash,uloga,otpad_id) VALUES
    ('admin@example.org',$1,'admin',null),('drugi@example.org',$1,'admin',null),
    ('admin@demo.ba',$1,'admin',null),('test@example.org',$1,'otpad',1)`, [hash]);
  t.mock.method(pool, 'query', async (sql, params) => {
    const r = await db.query(sql, params);
    return { ...r, rowCount: r.affectedRows || r.rows.length };
  });
  const app = express().set('trust proxy', 1);
  postaviZastitu(app);
  app.use(express.json());
  app.use('/api/auth', auth);
  app.use('/api/admin', admin);
  app.get('/api/panel', uloga('otpad', 'admin'), (req, res) => res.json({ ok: true }));
  const poziv = await lokalno(t, app);
  const prijava = email => poziv('auth/prijava', { body: { email, lozinka } });
  const kolacic = r => r.headers.get('set-cookie')?.split(';')[0];
  assert.equal(await (await poziv('auth/sesija')).json(), null);
  const vlasnik = await prijava('admin@example.org');
  assert.equal(vlasnik.status, 200);
  const odgovor = await vlasnik.json();
  assert.equal('token' in odgovor, false);
  assert.equal(odgovor.korisnik.mozeDemo, false);
  for (const atribut of ['HttpOnly','Secure','SameSite=Lax','Max-Age=28800'])
    assert.ok(vlasnik.headers.get('set-cookie').includes(atribut));
  assert.equal(vlasnik.headers.get('x-powered-by'), null);
  assert.equal(vlasnik.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(vlasnik.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(vlasnik.headers.get('content-security-policy'), "frame-ancestors 'self'");
  assert.equal(vlasnik.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.ok(vlasnik.headers.get('strict-transport-security').startsWith('max-age='));
  const cookie = kolacic(vlasnik);
  assert.deepEqual(await (await poziv('auth/sesija', { cookie })).json(), odgovor.korisnik);
  assert.equal((await prijava('ADMIN@DEMO.BA')).status, 401);
  assert.equal((await poziv('auth/demo')).status, 401);
  assert.equal((await poziv('auth/demo', { cookie })).status, 403);
  assert.equal((await poziv('auth/demo', { cookie, body: { email:'admin@demo.ba' } })).status, 403);
  const otpad = kolacic(await prijava('test@example.org'));
  const panel = () => poziv('panel', { cookie: otpad });
  assert.equal((await panel()).status, 200);
  assert.equal((await poziv('admin/dnevnik', { cookie: otpad })).status, 403);
  await db.exec('UPDATE korisnici SET otpad_id=2 WHERE id=4');
  assert.equal((await panel()).status, 401);
  await db.exec('UPDATE korisnici SET otpad_id=1 WHERE id=4');
  const blokiraj = origin => poziv('admin/otpadi/1', { method:'PUT', cookie, origin, body:{ odobren:false } });
  assert.equal((await blokiraj('https://example.org')).status, 403);
  assert.equal((await blokiraj()).status, 200);
  assert.equal((await panel()).status, 401);
  assert.equal((await prijava('test@example.org')).status, 401);
  const zapisi = await (await poziv('admin/dnevnik', { cookie })).json();
  assert.ok(zapisi.some(z => z.radnja === 'Blokiraj otpad #1' && z.status === 200));
  assert.ok(!JSON.stringify(zapisi).includes(lozinka));
  assert.equal((await poziv('auth/odjava', { cookie, body:{} })).status, 200);
  assert.equal((await poziv('admin/dnevnik', { cookie })).status, 401);
  const drugi = kolacic(await prijava('drugi@example.org'));
  await db.exec("UPDATE korisnici SET uloga='kupac' WHERE id=2");
  assert.equal((await poziv('admin/dnevnik', { cookie: drugi })).status, 401);
  await db.exec('DELETE FROM korisnici WHERE id=2');
  assert.equal((await poziv('auth/ja', { cookie: drugi })).status, 401);

  process.env.NODE_ENV = 'test';
  const privatna = kolacic(await prijava('admin@example.org'));
  assert.equal((await poziv('auth/demo', { cookie:privatna })).status, 200);
  const demo = await poziv('auth/demo', { cookie:privatna, body:{ email:'admin@demo.ba' } });
  assert.equal(demo.status, 200);
  process.env.DEMO_PRIJAVA = '0';
  assert.equal((await poziv('auth/ja', { cookie:kolacic(demo) })).status, 401);
});

test('Ograničenja broje neuspješne prijave po IP adresi i emailu te zasebno javne forme', async t => {
  const app = express().set('trust proxy', 1).use(express.json());
  app.post('/api/prijava', prijave, (req,res) => res.sendStatus(req.body.uspjeh ? 200 : 401));
  const oblici = [['registracija',registracije,5],['upiti',upiti,30],['narudzbe',narudzbe,15]];
  for (const [url,limit] of oblici) app.post('/api/' + url, limit, (_req,res) => res.sendStatus(200));
  const poziv = await lokalno(t, app);
  const ip = '192.0.2.10';
  const email = 'osoba@example.org';
  for (let i = 0; i < 2; i++) assert.equal((await poziv('prijava',{ip,body:{email,uspjeh:true}})).status,200);
  for (let i = 0; i < 10; i++) assert.equal((await poziv('prijava',{ip,body:{email}})).status,401);
  assert.equal((await poziv('prijava',{ip,body:{email:'novo@example.org'}})).status,429);
  assert.equal((await poziv('prijava',{ip:'192.0.2.11',body:{email:email.toUpperCase()}})).status,429);
  for (const [url,,n] of oblici) {
    for (let i=0; i<n; i++) assert.equal((await poziv(url,{ip,body:{}})).status,200);
    const r = await poziv(url,{ip,body:{}});
    assert.equal(r.status,429);
    assert.ok(r.headers.has('retry-after'));
  }
});
