import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearCliente } from '../src/services/api/cliente.js';
function memoria() {
 let actual=null;
 return {leer:async()=>actual,reservar:async envio=>{if(actual)throw new Error('Ya hay pendiente');actual=structuredClone(envio);},quitar:async clave=>{if(actual?.clave===clave)actual=null;},rechazar:async(clave,mensaje)=>{if(actual?.clave===clave)actual.rechazo=mensaje;},reemplazarRechazado:async(clave,envio)=>{if(actual?.clave!==clave||!actual.rechazo)throw new Error('Cambió');actual=structuredClone(envio);},descartarRechazado:async clave=>{if(actual?.clave!==clave||!actual.rechazo)throw new Error('Cambió');actual=null;}};
}
test('un 409 conserva archivos y permite corregir con confirmación y clave nueva', async()=>{
 const cola=memoria(), llamadas=[];
 const c=crearCliente({configuracion:()=>({servidor:'http://localhost',dispositivo:{id:'equipo'}}),cola,notificarCambio(){},confirmarReemplazo:()=>true,transporte:async(_url,opts)=>{
  llamadas.push(opts);return llamadas.length===1?new Response(JSON.stringify({mensaje:'DNI inválido'}),{status:409}):new Response(JSON.stringify({registro:{id:'ok'}}),{status:200});
 }});
 const archivos=[{campo:'evidencias',nombre:'foto.png',blob:new Blob(['imagen'],{type:'image/png'})}];
 await assert.rejects(c.enviar('/api/vehiculos/ingresos',{dni:'12345678'},archivos),e=>e.estado===409);
 const previo=await cola.leer();assert.equal(previo.rechazo,'DNI inválido');assert.equal(await previo.archivos[0].blob.text(),'imagen');
 await assert.rejects(c.recuperar(),/fue rechazado/);
 assert.equal((await c.enviar('/api/vehiculos/ingresos',{dni:'87654321'},archivos)).id,'ok');
 assert.notEqual(llamadas[0].headers['Idempotency-Key'],llamadas[1].headers['Idempotency-Key']);assert.equal(await llamadas[1].body.get('evidencias').text(),'imagen');assert.equal(await cola.leer(),null);
});
for(const estado of [502,503,504])test(`HTTP ${estado} conserva datos, fotos y clave; Recuperar confirma sin crear otro envío`,async()=>{
 const cola=memoria(),peticiones=[];
 const config={servidor:'http://localhost:5173',dispositivo:{id:'equipo'}};
 const cliente=crearCliente({reintentos:0,configuracion:()=>config,cola,notificarCambio(){},transporte:async(_url,opciones)=>{
  peticiones.push(opciones);
  return peticiones.length===1?new Response('<html>Bad Gateway</html>',{status:estado}):new Response(JSON.stringify({registro:{id:'registro-ya-guardado'},repetida:true}),{status:200});
 }});
 const datos={presentaAnomalias:'Sí',nombre:'Ronda'},archivos=[{campo:'evidencias',nombre:'foto.jpg',blob:new Blob(['bytes-originales'],{type:'image/jpeg'})}];
 await assert.rejects(cliente.enviar('/api/rondas',datos,archivos),e=>e.estado===estado&&/Recuperar envío/.test(e.message));
 assert.equal(peticiones.length,1);
 const pendiente=await cola.leer();assert.deepEqual(pendiente.datos,datos);assert.equal(await pendiente.archivos[0].blob.text(),'bytes-originales');
 const clave=pendiente.clave;assert.equal(peticiones[0].headers['Idempotency-Key'],clave);
 assert.equal((await cliente.recuperar()).id,'registro-ya-guardado');
 assert.equal(peticiones.length,2);assert.equal(peticiones[1].headers['Idempotency-Key'],clave);assert.equal(await cola.leer(),null);
});

test('un fallo temporal se reintenta con la misma clave y los mismos archivos', async () => {
 const cola=memoria(), llamadas=[], esperas=[];
 const c=crearCliente({configuracion:()=>({servidor:'http://localhost:5173',dispositivo:{id:'equipo'}}),cola,notificarCambio(){},aleatorio:()=>0,esperar:async ms=>esperas.push(ms),transporte:async(_url,opts)=>{
  llamadas.push(opts); if(llamadas.length===1) throw new Error('corte');
  return new Response(JSON.stringify({registro:{id:'ok'}}),{status:200});
 }});
 const foto=new Blob(['original'],{type:'image/jpeg'});
 assert.equal((await c.enviar('/api/rondas',{nombre:'Prueba'},[{campo:'evidencias',nombre:'foto.jpg',blob:foto}])).id,'ok');
 assert.equal(llamadas.length,2); assert.deepEqual(esperas,[2000]);
 assert.equal(llamadas[0].headers['Idempotency-Key'],llamadas[1].headers['Idempotency-Key']);
 assert.equal(await llamadas[1].body.get('evidencias').text(),'original');
 assert.equal(await cola.leer(),null);
});

test('si falla el reintento, conserva el envío; un error de autorización no se reintenta', async () => {
 for(const status of [503,403]) {
  const cola=memoria(); let intentos=0;
  const c=crearCliente({configuracion:()=>({servidor:'http://localhost',dispositivo:{id:'equipo'}}),cola,notificarCambio(){},esperar:async()=>{},transporte:async()=>{intentos++;return new Response(JSON.stringify({mensaje:'Error'}),{status});}});
  await assert.rejects(c.enviar('/api/rondas',{nombre:'Prueba'}));
  assert.equal(intentos,status===503?3:1); assert.ok(await cola.leer());
 }
});

test('errores del servidor muestran la referencia para localizar el problema',async()=>{
 const referencia='11111111-1111-4111-8111-111111111111';
 const c=crearCliente({configuracion:()=>({servidor:'http://localhost',dispositivo:{id:'equipo'}}),notificarCambio(){},transporte:async()=>new Response(JSON.stringify({mensaje:'Error interno',solicitudId:referencia}),{status:500})});
 await assert.rejects(c.obtener('/api/personal/accesos'),e=>e.estado===500 && e.message.includes(referencia));
});

test('dos rechazos temporales se reintentan con la misma clave y los mismos archivos', async () => {
 const cola=memoria(), claves=[], esperas=[];
 const c=crearCliente({configuracion:()=>({servidor:'http://localhost',dispositivo:{id:'equipo'}}),cola,notificarCambio(){},aleatorio:()=>0,esperar:async ms=>esperas.push(ms),transporte:async(_url,opts)=>{
  claves.push(opts.headers['Idempotency-Key']);
  return claves.length < 3 ? new Response(JSON.stringify({mensaje:'Ocupado'}),{status:503}) : new Response(JSON.stringify({registro:{id:'ok'}}),{status:200});
 }});
 assert.equal((await c.enviar('/api/rondas',{nombre:'Prueba'})).id,'ok');
 assert.deepEqual(esperas,[2000,4000]); assert.equal(new Set(claves).size,1); assert.equal(await cola.leer(),null);
});

test('avisa si todos los archivos juntos exceden 30 MiB antes de reservar o enviar', async () => {
 let reservado=false, peticiones=0;
 const c=crearCliente({configuracion:()=>({servidor:'http://localhost',dispositivo:{id:'equipo'}}),notificarCambio(){},cola:{reservar:async()=>{reservado=true;}},transporte:async()=>{peticiones++;}});
 const foto=new Blob([new Uint8Array(4 * 1024 * 1024 + 1)],{type:'image/png'});
 await assert.rejects(c.enviar('/api/vehiculos/ingresos',{},Array.from({length:8},(_,i)=>({campo:`foto${i}`,nombre:'foto.png',blob:foto}))),e=>e.estado===413 && /30 MB/.test(e.message));
 assert.equal(reservado,false);assert.equal(peticiones,0);
});
