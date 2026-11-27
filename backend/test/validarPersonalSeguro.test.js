import test from "node:test";
import assert from "node:assert/strict";
import { obtenerPersonalActivoUnico, exigirPersonalPermitido } from "../src/modules/catalogos/validarPersonal.js";

const cliente = (rows) => ({ query: async (_sql, valores) => {
  assert.deepEqual(valores, ["12345678"]);
  return { rows };
} });

test("resuelve el DNI con el nombre del catálogo", async () => {
  const persona = { id: 1, nombre_completo: "NOMBRE DEL CATÁLOGO", area: "OPERACIONES" };
  assert.equal((await obtenerPersonalActivoUnico(cliente([persona]), "12345678")).nombre_completo, persona.nombre_completo);
});

test("rechaza DNI ausente o duplicado", async () => {
  for (const filas of [[], [{ id: 1, nombre_completo: "A" }, { id: 2, nombre_completo: "B" }]]) {
    await assert.rejects(obtenerPersonalActivoUnico(cliente(filas), "12345678"), /persona activa única/);
  }
});

test("excluye mantenimiento sin impedir otras áreas", () => {
  assert.throws(() => exigirPersonalPermitido({ area: "Mantenimiento - OPE" }), /mantenimiento/);
  assert.doesNotThrow(() => exigirPersonalPermitido({ area: "OPERACIONES" }));
  assert.doesNotThrow(() => exigirPersonalPermitido({ area: null }));
});
