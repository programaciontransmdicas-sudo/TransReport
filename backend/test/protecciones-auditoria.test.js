import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {crearApp} from '../src/app.js';
import {crearPersonalService} from '../src/modules/personal/service.js';

test('el ingreso antiguo rechaza mantenimiento en el servidor', async()=>{
 let guardado=false;
 const c={query:async(sql)=>{
  if(sql.includes('FROM public.personal'))return {rows:[{id:1,nombre_completo:'PERSONA',area:'MANTENIMIENTO - OPE'}]};
  if(sql.startsWith('INSERT INTO transreport.registros'))guardado=true;
  return {rows:[]};
 }};
 await assert.rejects(crearPersonalService({almacen:{}}).crear(c,{dni:'12345678',base:'Peruarbo'},[],{base:'Peruarbo'}),/mantenimiento/);
 assert.equal(guardado,false);
});

test('equipos autorizados comparten red sin compartir su cuota individual', async()=>{
 const pool={query:async(sql,args)=>({rows:sql.includes('FROM transreport.dispositivos')?[{id:args[0],base:'Peruarbo',version:1}]:[]})};
 const app=crearApp({pool,almacen:{},logger:{error(){}},limitar:true});
 const pedir=(token)=>request(app).get('/api/catalogos/buscar/personal?q=abc').set('Cookie','transreport_dispositivo='+token.repeat(43));
 const resultados=await Promise.all([...Array.from({length:100},()=>pedir('a')),...Array.from({length:100},()=>pedir('b'))]);
 assert.equal(resultados.filter(r=>r.status===200).length,200);
 const extra=await Promise.all(Array.from({length:81},()=>pedir('a')));
 assert.equal(extra.filter(r=>r.status===429).length,1);
});
