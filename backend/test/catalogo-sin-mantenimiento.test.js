import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { crearPersonalController } from '../src/modules/personal/controller.js';

test('el catálogo excluye Mantenimiento de ingresos, pero permite consultar personal ya dentro', async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA transreport;
      CREATE TABLE public.personal(id integer, nombre_completo text, dni text, estado text, area text, cargo text);
      CREATE TABLE public.clientes(id integer, nombre text);
      CREATE TABLE public.cliente_operaciones(id integer, cliente_id integer, nombre text);
      CREATE TABLE transreport.registros(tipo text, datos jsonb);
      INSERT INTO public.personal VALUES
        (1,'OPERACIONES','11111111','Activo','Operaciones','Operador'),
        (2,'MANTENIMIENTO','22222222','Activo','  MaNtEnImIeNtO  ','Técnico'),
        (3,'TALLER','33333333','Activo','Jefatura de Mantenimiento','Técnico'),
        (4,'SIN ÁREA','44444444','Activo',NULL,'Operador'),
        (5,'DENTRO','55555555','Activo','Operaciones','Operador'),
        (6,'INACTIVO','66666666','Inactivo','Operaciones','Operador');
      INSERT INTO transreport.registros VALUES ('personal', '{"dni":"55555555","estado":"En instalaciones"}');`);
    const c = crearPersonalController({ pool: db });
    const consultar = async (incluirDentro) => {
      let result;
      await c.listarPersonalActivo({query: incluirDentro ? {incluirDentro:'1'} : {}}, {json: value => { result = value.personas; }});
      return result.map(p => p.dni).sort();
    };
    assert.deepEqual(await consultar(false), ['11111111','44444444']);
    assert.deepEqual(await consultar(true), ['11111111','22222222','33333333','44444444','55555555']);
  } finally { await db.close(); }
});
