import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { crearApp } from '../src/app.js';

test('el origen permitido recibe CORS con credenciales; el origen ajeno se rechaza', async () => {
  const app = crearApp({ pool: {}, almacen: {}, origenes: ['https://app.example'], limitar: false });
  const permitido = await request(app).get('/api/acceso').set('Origin', 'https://app.example');
  assert.equal(permitido.status, 200);
  assert.equal(permitido.headers['access-control-allow-origin'], 'https://app.example');
  assert.equal(permitido.headers['access-control-allow-credentials'], 'true');
  const ajeno = await request(app).get('/api/acceso').set('Origin', 'https://ajeno.example');
  assert.equal(ajeno.status, 403);
  assert.equal(ajeno.headers['access-control-allow-credentials'], undefined);
});

test('la cookie entre sitios requiere HTTPS y mantiene el valor seguro predeterminado', async () => {
  const { opcionesCookie } = await import('../src/modules/dispositivos/credencial.js');
  assert.equal(opcionesCookie(true).sameSite, 'lax');
  assert.equal(opcionesCookie(true, true).sameSite, 'none');
  assert.equal(opcionesCookie(true, true).secure, true);
  assert.throws(() => crearApp({ pool: {}, almacen: {}, cookieEntreSitios: true }), /requieren HTTPS/);
});

test('habilitación entre sitios emite cookie segura y permite consultar el acceso', async () => {
  const dispositivo = { id: '11111111-1111-4111-8111-111111111111', nombre: 'Tablet', base: 'Peruarbo', version: 1 };
  const pool = { query: async () => ({ rows: [dispositivo] }) };
  const app = crearApp({ pool, almacen: {}, origenes: ['https://app.example'], cookieSegura: true, cookieEntreSitios: true, limitar: false });
  const habilitado = await request(app).post('/api/acceso/habilitar')
    .set('Origin', 'https://app.example').send({ codigo: 'a'.repeat(43) });
  assert.equal(habilitado.status, 200);
  const cookie = habilitado.headers['set-cookie'][0];
  assert.match(cookie, /__Host-transreport_dispositivo=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=None/);
  const acceso = await request(app).get('/api/acceso')
    .set('Origin', 'https://app.example').set('Cookie', cookie.split(';')[0]);
  assert.equal(acceso.status, 200);
  assert.equal(acceso.body.autorizado, true);
  assert.equal(acceso.body.dispositivo.id, dispositivo.id);
});
