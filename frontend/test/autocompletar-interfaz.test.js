import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { createElement as h, useRef, act } from 'react';
const dom = new JSDOM('<!doctype html><div id="root"></div>', {url:'http://localhost:5173'});
for (const [k,v] of Object.entries({window:dom.window,document:dom.window.document,Event:dom.window.Event,FormData:dom.window.FormData,IS_REACT_ACT_ENVIRONMENT:true})) Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
const { createRoot } = await import('react-dom/client');
const vite = await createServer({root:fileURLToPath(new URL('../',import.meta.url)),server:{middlewareMode:true},appType:'custom',logLevel:'error'});
const { BuscadorCatalogo, useVinculoPersona } = await vite.ssrLoadModule('/src/components/catalogos/BuscadorCatalogo.jsx');
const { api } = await vite.ssrLoadModule('/src/services/api/cliente.js');
const { establecerEquipo } = await vite.ssrLoadModule('/src/services/api/configuracion.js');
const { FormularioControl } = await vite.ssrLoadModule('/src/components/comunes/ElementosControl.jsx');
const { personalIngreso } = await vite.ssrLoadModule('/src/config/camposFormularios.js');
const { default: IngresoVehiculo } = await vite.ssrLoadModule('/src/modules/vehiculos/components/IngresoVehiculo.jsx');
const { default: SalidaVehiculo } = await vite.ssrLoadModule('/src/modules/vehiculos/components/SalidaVehiculo.jsx');
const { default: DetalleVehiculo } = await vite.ssrLoadModule('/src/modules/vehiculos/components/DetalleVehiculo.jsx');
api.obtener = async ruta => ruta === '/api/configuracion' ? {opciones:[['origen','Ejemplo: base'],['destino','Ejemplo: taller'],['repuesto','Presente'],['carga','Sin carga']].map(([campo,valor])=>({modulo:'vehiculos',campo,valor,activo:true}))} : {registros:[]};
establecerEquipo({ id:'tablet', base:'Peruarbo' });
let fallo=false;
api.pedir = async () => { if (fallo) throw new Error('sin red'); return {json:async()=>[{id:5,nombre_completo:'PEREZ, ANA',dni:'12345678',cargo:'CONDUCTORA'}]}; };
function Formulario(){const f=useRef(null);const link=useVinculoPersona(f);return h('form',{ref:f},h('label',{htmlFor:'nombre'},'Nombre'),h(BuscadorCatalogo,{tipo:'personal',id:'nombre',name:'nombre',onSeleccionar:link.elegir,onEditar:v=>link.editar('nombre',v)}),h('label',{htmlFor:'dni'},'DNI'),h(BuscadorCatalogo,{tipo:'personal',id:'dni',name:'dni',onSeleccionar:link.elegir,onEditar:v=>link.editar('dni',v)}));}
const root=createRoot(document.getElementById('root'));
const espera=()=>new Promise(r=>setTimeout(r,370));
async function escribir(el,valor){const setter=Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set;await act(async()=>{el.focus();setter.call(el,valor);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});await act(async()=>{await espera()});}
after(async()=>{await act(async()=>root.unmount());await vite.close();dom.window.close()});
test('seleccionar nombre completa DNI y editarlo limpia sólo el dato vinculado',async()=>{await act(async()=>root.render(h(Formulario)));const nombre=document.getElementById('nombre'),dni=document.getElementById('dni');await escribir(nombre,'PEREZ');const boton=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('PEREZ, ANA'));assert.ok(boton,'aparece resultado');await act(async()=>boton.click());assert.equal(nombre.value,'PEREZ, ANA');assert.equal(dni.value,'12345678');await escribir(nombre,'PERSONA DIFERENTE');assert.equal(dni.value,'');});
test('sin red muestra aviso y permite escribir manualmente',async()=>{fallo=true;const nombre=document.getElementById('nombre');await escribir(nombre,'PERSONA MANUAL');assert.match(document.body.textContent,/No se pudo buscar/);assert.equal(nombre.value,'PERSONA MANUAL');});

test('el formulario real de personal conserva nombre y DNI seleccionados al guardar',async()=>{fallo=false;let guardado=null;await act(async()=>root.render(h(FormularioControl,{campos:personalIngreso,onGuardar:async datos=>{guardado=datos},onVolver:()=>{},ocupado:false})));const nombre=document.getElementById('control-nombre');await escribir(nombre,'PEREZ');const boton=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('PEREZ, ANA'));assert.ok(boton);await act(async()=>boton.click());const form=document.querySelector('form');form.elements.namedItem('operacion').value='OPERACION';form.elements.namedItem('motivo').value='INGRESO';form.elements.namedItem('agente').value='AGENTE';await act(async()=>{form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}))});assert.equal(guardado.nombre,'PEREZ, ANA');assert.equal(guardado.dni,'12345678');});

for (const [nombre, Componente, idDni, idNombre] of [
  ['ingreso', IngresoVehiculo, 'dni', 'conductor'],
  ['salida independiente', SalidaVehiculo, 'dni-salida', 'conductor-salida'],
]) {
 test(`en ${nombre} el DNI completa el nombre de solo lectura`, async()=>{
  api.pedir=async(url)=>{assert.match(url,/\/api\/catalogos\/conductores\/12345678/);return {json:async()=>({conductor:{id:5,nombre_completo:'PEREZ, ANA',dni:'12345678'}})}};
  await act(async()=>root.render(h(Componente,{onGuardar:()=>{},onVolver:()=>{}})));
  const dni=document.getElementById(idDni), campo=document.getElementById(idNombre);assert.equal(campo.readOnly,true);assert.equal(campo.value,'');
  const operacion=document.querySelector('[name=operacion]');assert.ok(operacion.compareDocumentPosition(dni) & 4);assert.ok(dni.compareDocumentPosition(campo) & 4);
  await escribir(dni,'12345678'); assert.equal(campo.value,'PEREZ, ANA');
  await escribir(dni,'1234567'); assert.equal(campo.value,'');
 });
}

test('la salida vinculada consulta el DNI del ingreso y permite actualizarlo', async()=>{
 api.pedir=async url=>({json:async()=>({conductor:{dni:url.slice(-8),nombre_completo:'CONDUCTOR CONSULTADO'}})});
 await act(async()=>root.render(h(SalidaVehiculo,{key:'salida-vinculada',vehiculo:{dni:'12345678',placa:'ABC123',fecha:'2026-10-27T08:00',kilometraje:100},onGuardar:()=>{},onVolver:()=>{}})));
 await act(async()=>{await espera()}); assert.equal(document.getElementById('conductor-salida').value,'CONDUCTOR CONSULTADO');
 assert.match(document.body.textContent,/DNI del conductor que sale/); assert.match(document.body.textContent,/quien realmente se retira/);
 await escribir(document.getElementById('dni-salida'),'87654321'); assert.equal(document.getElementById('conductor-salida').value,'CONDUCTOR CONSULTADO');
});

test('si el DNI no existe o la conexión falla, el nombre queda vacío', async()=>{
 for (const [codigo,texto] of [[404,/No se encontró personal activo/],[409,/DNI está duplicado/],[503,/No se pudo consultar el DNI/]]) {
  api.pedir=async()=>{throw Object.assign(new Error('error'),{estado:codigo})};
  await act(async()=>root.render(h(IngresoVehiculo,{key:String(codigo),onGuardar:()=>{},onVolver:()=>{}})));
  await escribir(document.getElementById('dni'),'12345678');
  assert.equal(document.getElementById('conductor').value,''); assert.match(document.body.textContent,texto);
 }
});

test('un toque en iPhone selecciona el resultado aun si el campo pierde el foco primero',async()=>{
 api.pedir=async()=>({json:async()=>[{id:5,nombre_completo:'PEREZ, ANA',dni:'12345678',cargo:'CONDUCTORA'}]});
 fallo=false; await act(async()=>root.render(h(Formulario)));
 const nombre=document.getElementById('nombre'), dni=document.getElementById('dni');
 await escribir(nombre,'PEREZ');
 const boton=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('PEREZ, ANA'));
 assert.ok(boton);
 await act(async()=>{nombre.dispatchEvent(new dom.window.FocusEvent('focusout',{bubbles:true,relatedTarget:null})); await new Promise(r=>setTimeout(r,100)); boton.click();});
 assert.equal(nombre.value,'PEREZ, ANA'); assert.equal(dni.value,'12345678');
});
test('seleccionar placa permanece disponible si el foco se pierde antes del clic',async()=>{
 const pedirAnterior=api.pedir;
 try {
  api.pedir=async()=>({json:async()=>[{placa:'V0T715'}]});
  await act(async()=>root.render(h(BuscadorCatalogo,{tipo:'vehiculos',id:'placa-ios',name:'placa'})));
  const placa=document.getElementById('placa-ios'); await escribir(placa,'V0T');
  const boton=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('V0T715')); assert.ok(boton);
  await act(async()=>{placa.dispatchEvent(new dom.window.FocusEvent('focusout',{bubbles:true,relatedTarget:null})); await new Promise(r=>setTimeout(r,100)); boton.click();});
  assert.equal(placa.value,'V0T715');
 } finally {api.pedir=pedirAnterior;}
});

test('ingreso de vehículo busca y exige seleccionar un agente de seguridad', async () => {
  let consulta = '', guardado;
  api.pedir = async (url) => { if (url.includes('/conductores/')) return {json:async()=>({conductor:{id:5,nombre_completo:'PEREZ, ANA',dni:'12345678'}})}; consulta = url; return { json: async () => [{ id: 10, nombre_completo: 'AGENTE, ANA', dni: '10000001', cargo: 'AGENTE DE SEGURIDAD PATRIMONIAL' }] }; };
  await act(async () => root.render(h(IngresoVehiculo, { onGuardar: datos => { guardado = datos; }, onVolver: () => {} })));
  const form = document.querySelector('form');
  for (const [id, texto] of [['origen', 'Ejemplo: base'], ['repuesto', 'Presente'], ['carga', 'Sin carga']]) {
    const selector = document.getElementById(id);
    await act(async () => selector.click());
    const opcion = [...selector.parentElement.querySelectorAll('[role=option]')].find(x => x.textContent === texto);
    await act(async () => opcion.click());
  }
  await escribir(document.getElementById('dni'), '12345678');
  const valores = { base: 'Peruarbo', fecha: '2026-11-18T10:00', placa: 'ABC123', operacion: 'CLIENTE', kilometraje: '12345678' };
  const completar = () => { for (const [nombre, valor] of Object.entries(valores)) form.elements.namedItem(nombre).value = valor; };
  completar();
  const km = form.elements.namedItem('kilometraje');
  assert.equal(km.maxLength, 8); assert.equal(km.pattern, '[0-9]{1,8}');
  assert.equal(form.elements.namedItem('condicion'), null); assert.equal(form.elements.namedItem('precintos'), null);
  const agente = form.elements.namedItem('agente');
  await escribir(agente, '10000001');
  assert.match(consulta, /\/api\/catalogos\/buscar\/agentes\?/);
  completar();
  await act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.match(document.body.textContent, /Seleccione un agente de Seguridad Patrimonial/);
  const resultado = [...document.querySelectorAll('button')].find(x => x.textContent.includes('AGENTE, ANA'));
  assert.ok(resultado); await act(async () => resultado.click());
  assert.equal(agente.value, 'AGENTE, ANA');
  completar();
  await act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.match(document.body.textContent, /Faltan fotografías/);
  const espejos = document.querySelector('.espejos-ingreso');
  assert.match(espejos.textContent, /Opcional/);
  assert.doesNotMatch(espejos.textContent, /Elegir fotos \*/);
  for (const vista of ['Frente', 'Lateral izquierdo', 'Lateral derecho', 'Parte posterior', 'Interior de cabina']) {
    const input = document.querySelector(`input[aria-label="Elegir fotografía: ${vista}"]`);
    assert.ok(input);
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['test'], 'foto.png', { type: 'image/png' })] });
    await act(async () => input.dispatchEvent(new dom.window.Event('change', { bubbles: true })));
  }
  const desviacion = document.getElementById('desviacion');
  await act(async () => desviacion.click());
  const no = [...desviacion.parentElement.querySelectorAll('[role=option]')].find(o => o.textContent === 'No');
  await act(async () => no.click());
  completar();
  await act(async () => form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  assert.ok(guardado);
  assert.equal(guardado.fotosEspejos.length, 0);
  assert.equal(Object.keys(guardado.fotos).length, 5);
});

test('desviación muestra descripción y fotos solo al elegir Sí', async () => {
  await act(async () => root.render(h(IngresoVehiculo, { onGuardar: () => {}, onVolver: () => {} })));
  const boton = document.getElementById('desviacion');
  assert.ok(boton);
  assert.equal(document.getElementById('descripcionDesviacion'), null);
  await act(async () => boton.click());
  const si = [...boton.parentElement.querySelectorAll('[role=option]')].find(o => o.textContent === 'Sí');
  await act(async () => si.click());
  assert.ok(document.getElementById('descripcionDesviacion'));
  assert.match(document.body.textContent, /Fotos de la desviación/);
  await act(async () => boton.click());
  const no = [...boton.parentElement.querySelectorAll('[role=option]')].find(o => o.textContent === 'No');
  await act(async () => no.click());
  assert.equal(document.getElementById('descripcionDesviacion'), null);
});

test('la salida busca al agente de Seguridad Patrimonial por nombre o DNI', async () => {
 let consulta='';
 api.pedir=async url => {consulta=url;return {json:async()=>[{id:10,nombre_completo:'AGENTE, ANA',dni:'10000001',cargo:'AGENTE DE SEGURIDAD PATRIMONIAL'}]};};
 await act(async()=>root.render(h(SalidaVehiculo,{onGuardar:()=>{},onVolver:()=>{}})));
 const agente=document.getElementById('agente-salida');await escribir(agente,'10000001');
 assert.match(consulta,/\/api\/catalogos\/buscar\/agentes\?/);
 const opcion=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('AGENTE, ANA'));
 assert.ok(opcion);await act(async()=>opcion.click());assert.equal(agente.value,'AGENTE, ANA');
});

test('una respuesta tardía de otro DNI no cambia el conductor actual', async () => {
 let resolverAnterior;
 api.pedir=async url => {
  if (url.endsWith('11111111')) return new Promise(resolve => {resolverAnterior=resolve});
  return {json:async()=>({conductor:{dni:'22222222',nombre_completo:'CONDUCTOR DOS'}})};
 };
 await act(async()=>root.render(h(IngresoVehiculo,{key:'consulta-rapida',onGuardar:()=>{},onVolver:()=>{}})));
 const dni=document.getElementById('dni');
 await escribir(dni,'11111111');assert.ok(resolverAnterior);
 await escribir(dni,'22222222');
 assert.equal(document.getElementById('conductor').value,'CONDUCTOR DOS');
 await act(async()=>resolverAnterior({json:async()=>({conductor:{dni:'11111111',nombre_completo:'CONDUCTOR UNO'}})}));
 assert.equal(document.getElementById('conductor').value,'CONDUCTOR DOS');
});

for (const [nombre, Componente, idDni, idNombre] of [
  ['ingreso', IngresoVehiculo, 'dni', 'conductor'],
  ['salida', SalidaVehiculo, 'dni-salida', 'conductor-salida'],
]) {
 test(`${nombre}: filtra por parte del DNI y completa al tocar una coincidencia`, async () => {
  api.pedir = async url => url.includes('/buscar/personal?')
    ? {json:async()=>[{id:1,nombre_completo:'PEREZ, ANA',dni:'12345678',cargo:'CONDUCTORA'},{id:2,nombre_completo:'OTRO, JUAN',dni:'99999999'}]}
    : {json:async()=>({conductor:{id:1,nombre_completo:'PEREZ, ANA',dni:'12345678'}})};
  await act(async()=>root.render(h(Componente,{key:`parcial-${nombre}`,onGuardar:()=>{},onVolver:()=>{}})));
  const dni=document.getElementById(idDni), nombreInput=document.getElementById(idNombre);
  await escribir(dni,'1234');
  const opciones=[...document.querySelectorAll('.catalogo-resultados button')];
  assert.equal(opciones.length,1);assert.match(opciones[0].textContent,/PEREZ, ANA/);
  await act(async()=>{dni.dispatchEvent(new dom.window.FocusEvent('focusout',{bubbles:true,relatedTarget:null}));await new Promise(r=>setTimeout(r,100));opciones[0].click();});
  assert.equal(dni.value,'12345678');
  await act(async()=>{await espera()});
  assert.equal(nombreInput.value,'PEREZ, ANA');assert.equal(nombreInput.readOnly,true);
 });
}

test('el detalle confirma la salida personal o conserva la advertencia de una salida vehicular guardada', async () => {
 const vehiculo = { placa: 'CAM-002', estado: 'Salida registrada', base: 'Peruarbo', ingresoRegistrado: false, conductor: 'CONDUCTOR REAL', dni: '12345678', salida: { fecha: '2026-10-27T10:00', agente: 'AGENTE', kilometraje: 100, conductor: 'CONDUCTOR REAL', dni: '12345678', destino: 'Base' } };
 for (const [estadoPersonal, texto] of [
   ['REGISTRADA', /La salida del conductor se registró también en Personal/],
   ['SIN_INGRESO', /No se encontró un ingreso personal abierto/],
   ['OTRA_BASE', /ingreso personal abierto en otra base/],
   ['FECHA_ANTERIOR', /hora de salida vehicular es anterior/],
   ['DNI_NO_CONFIRMADO', /no confirmó el DNI de salida/],
 ]) {
   await act(async () => root.render(h(DetalleVehiculo, { vehiculo: { ...vehiculo, salida: { ...vehiculo.salida, estadoPersonal } } })));
   assert.match(document.querySelector('[role="status"]').textContent, texto);
   if (estadoPersonal !== 'REGISTRADA') assert.match(document.querySelector('[role="status"]').textContent, /Salida del vehículo guardada/);
 }
 await act(async () => root.render(h(DetalleVehiculo, { vehiculo })));
 assert.equal(document.querySelector('[role="status"]'), null);
});
