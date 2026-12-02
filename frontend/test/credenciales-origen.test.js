import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCliente } from '../src/services/api/cliente.js';

test('las solicitudes a la API admiten la cookie del dispositivo', async () => {
  let opciones;
  const cliente = crearCliente({
    configuracion: () => ({ servidor: 'https://api.example' }),
    transporte: async (_url, o) => { opciones = o; return new Response('{}'); },
  });
  await cliente.obtener('/api/acceso');
  assert.equal(opciones.credentials, 'include');
});