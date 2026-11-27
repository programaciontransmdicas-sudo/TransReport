import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { pendientes } from '../src/services/api/pendientes.js';

test('solo un envío rechazado se reemplaza o descarta con su clave', async () => {
 const a={clave:'a',ruta:'/api/rondas',servidor:'servidor',dispositivo:'uno',archivos:[{blob:new Blob(['foto'])}]};
 await pendientes.reservar(a);
 await assert.rejects(pendientes.descartarRechazado('a'));
 await pendientes.rechazar('a','Conflicto');
 assert.equal(await (await pendientes.leer()).archivos[0].blob.text(),'foto');
 await assert.rejects(pendientes.reemplazarRechazado('incorrecta',{...a,clave:'b'}));
 await pendientes.reemplazarRechazado('a',{...a,clave:'b'});
 assert.equal((await pendientes.leer()).clave,'b');
 await assert.rejects(pendientes.descartarRechazado('b'));
 await pendientes.rechazar('b','Conflicto');
 await pendientes.descartarRechazado('b');
 assert.equal(await pendientes.leer(),null);
});
