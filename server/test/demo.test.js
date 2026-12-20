import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../db/index.js';
import { potpisi } from '../lib/auth.js';
import auth from '../routes/auth.js';

test('Samo vlasnik može pokrenuti privatnu demo sesiju', async t => {
  const env = process.env;
  process.env = { ...env, ADMIN_EMAIL: 'admin@example.org', DEMO_PRIJAVA: '1', JWT_SECRET: 'test' };
  t.after(() => { process.env = env; });
  const vlasnik = { id: 1, email: process.env.ADMIN_EMAIL, uloga: 'admin' };
  const drugi = { ...vlasnik, id: 2, email: 'drugi@example.org' };
  const demo = { ...vlasnik, id: 3, email: 'admin@demo.ba' };
  t.mock.method(pool, 'query', async (_, params) => ({
    rows: [vlasnik, drugi, demo].filter(k => params ? [k.email, k.id].includes(params[0]) : k === demo)
  }));
  const server = express().use(express.json(), auth).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  const poziv = (token, body, ruta = 'demo') => fetch('http://127.0.0.1:' + server.address().port + '/' + ruta, {
    method: body ? 'POST' : 'GET', body: JSON.stringify(body),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }
  });
  for (const body of [undefined, { email: demo.email }]) {
    assert.equal((await poziv('', body)).status, 401);
    assert.equal((await poziv(jwt.sign(demo, 'test'), body)).status, 401);
    assert.equal((await poziv(potpisi(drugi), body)).status, 403);
  }
  assert.equal((await poziv('', { email: demo.email }, 'prijava')).status, 401);
  assert.equal((await poziv(potpisi(vlasnik))).status, 200);
  const r = await (await poziv(potpisi(vlasnik), { email: demo.email })).json();
  assert.equal(r.korisnik.mozeDemo, true);
  assert.equal((await poziv(r.token)).status, 200);
  process.env.DEMO_PRIJAVA = '0';
  assert.equal((await poziv(potpisi(vlasnik))).status, 403);
});
