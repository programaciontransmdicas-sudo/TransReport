import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("la migración admite fotos de espejos y conserva las vistas anteriores", async () => {
  const db = new PGlite();
  try {
    await db.exec(`CREATE SCHEMA transreport;
      CREATE TABLE transreport.fotos_vehiculos (
        vista text NOT NULL CHECK (vista IN ('Frente', 'Lateral izquierdo',
          'Lateral derecho', 'Parte posterior', 'Interior de cabina'))
      );
      INSERT INTO transreport.fotos_vehiculos VALUES ('Frente');`);
    const sql = await readFile(new URL("../migrations/013_fotos_espejos_vehiculos.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec("INSERT INTO transreport.fotos_vehiculos VALUES ('Espejos 1'), ('Espejos 2')");
    const { rows } = await db.query("SELECT vista FROM transreport.fotos_vehiculos ORDER BY vista");
    assert.deepEqual(rows.map((r) => r.vista), ["Espejos 1", "Espejos 2", "Frente"]);
    await assert.rejects(db.exec("INSERT INTO transreport.fotos_vehiculos VALUES ('desconocida')"));
  } finally {
    await db.close();
  }
});
