import ExcelJS from "exceljs";
import { v2 as cloudinary } from "cloudinary";
import { crearAlmacenCloudinary } from "../src/services/cloudinaryService.js";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { PGlite } from "@electric-sql/pglite";
import request from "supertest";
import { crearApp } from "../src/app.js";
import { aplicarMigraciones } from "../src/services/migracionesService.js";
import { hash } from "../src/services/operacionesService.js";
import { VISTAS } from "../src/modules/vehiculos/schemas.js";

let db,
  pool,
  app,
  cola = Promise.resolve(),
  fallarFoto = 0,
  fallarEvento = false,
  fallarCommit = false,
  fallarBorrado = false;
const logs = [],
  subidos = new Map(),
  borrados = [];
let intentos = 0;
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6mhsAAAAASUVORK5CYII=",
  "base64",
);
const docx = Buffer.from(
  "UEsDBBQAAAAIAPtmW13GEnoHrAAAAPEAAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbF2Puw7CMAxFf6XKihoXBgaUlIEdGPgBK3HbiOahJBT4exKQOjBax/dcWxxfdm4Wisl4J9mWd+zYi9s7UGoKcUmyKedwAEhqIouJ+0CukMFHi7mMcYSA6o4jwa7r9qC8y+Rym6uD9eJS5NFoaq4Y8xktSQZPHzVorx62bPJiY83pF6vNkmEIs1GYy02wOP3X2fphMIrWfLWF6BWlZNxoZ74Si8Ztqh56Ad+n+g9QSwMEFAAAAAgA+2ZbXdVfP7+KAAAAtQAAABEAAAB3b3JkL2RvY3VtZW50LnhtbEXOwQ7CIAwG4FchPMCKHjwQth18A/UF2KjbkkFJYU7fXpgHL1/T/mlT07/9Kl7IaaHQylOjZN+ZXTsaN48hixKHpPdWzjlHDZDGGb1NDUUMJXsSe5tLyxPsxC4yjZjSEia/wlmpC3i7BFlPDuQ+tcYKV3J3vz5uwqGIvOFgDdRZlQ/j4W8P/j91X1BLAQIUAxQAAAAIAPtmW13GEnoHrAAAAPEAAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQDFAAAAAgA+2ZbXdVfP7+KAAAAtQAAABEAAAAAAAAAAAAAAIAB3QAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAACAAIAgAAAAJYBAAAAAA==",
  "base64",
);
const pdf = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF",
);
const ipA = "192.168.10.11",
  ipB = "192.168.10.12",
  revocado = "192.168.10.13";
const almacen = {
  async subir(f, id) {
    intentos++;
    subidos.set(id, { buffer: Buffer.from(f.buffer), recurso: f.recurso });
    if (intentos === fallarFoto)
      throw new Error("Red perdida después de subir");
  },
  async borrar(f) {
    if (fallarBorrado) throw new Error("Red perdida al borrar");
    borrados.push(f.publicId);
    subidos.delete(f.publicId);
  },
  async abrir(f) {
    const dato = subidos.get(f.public_id);
    if (!dato) throw new Error("Archivo ausente");
    return Readable.from([dato.buffer]);
  },
};
async function tomar() {
  const anterior = cola;
  let release;
  cola = new Promise((r) => (release = r));
  await anterior;
  return release;
}
before(async () => {
  db = new PGlite();
  await db.waitReady;
  await db.exec(`CREATE TABLE public.clientes(id integer PRIMARY KEY,nombre text,activo boolean DEFAULT true);
    CREATE TABLE public.cliente_operaciones(id integer PRIMARY KEY,cliente_id integer REFERENCES public.clientes(id),nombre text,activo boolean DEFAULT true);
    CREATE TABLE public.vehiculos(placa varchar PRIMARY KEY,tipo_vehiculo text,activo boolean DEFAULT true,cliente_operacion_id integer REFERENCES public.cliente_operaciones(id),operacion text,cliente text);
    CREATE TABLE public.personal(id integer PRIMARY KEY,dni text UNIQUE,nombre_completo text);
    INSERT INTO public.clientes VALUES(1,'Cliente');INSERT INTO public.cliente_operaciones VALUES(1,1,'Operación',true);
    INSERT INTO public.vehiculos(placa,tipo_vehiculo,cliente_operacion_id) VALUES('B6Z714','Tracto',1);
    INSERT INTO public.personal VALUES(1,'12345678','PERSONAL DEL ERP');
    ALTER TABLE public.personal ADD COLUMN estado text DEFAULT 'Activo', ADD COLUMN cargo text DEFAULT 'Conductor', ADD COLUMN area text DEFAULT 'OPERACIONES';
    INSERT INTO public.personal(id,dni,nombre_completo) VALUES (2,'87654321','OTRO CONDUCTOR');`);
  const query = async (sql, params) => {
    if (fallarEvento && sql.startsWith("INSERT INTO transreport.eventos"))
      throw new Error("Fallo SQL simulado");
    const r =
      !params && sql.includes(";")
        ? (await db.exec(sql)).at(-1)
        : await db.query(sql, params);
    if (fallarCommit && sql === "COMMIT") {
      fallarCommit = false;
      throw new Error("Respuesta perdida tras COMMIT");
    }
    return { ...r, rowCount: r.affectedRows ?? r.rows.length };
  };
  pool = {
    async connect() {
      const release = await tomar();
      return { query, release };
    },
    async query(sql, p) {
      const release = await tomar();
      try {
        return await query(sql, p);
      } finally {
        release();
      }
    },
  };
  assert.equal((await aplicarMigraciones(pool)).at(-1)?.nombre, "015_fotos_kilometraje_espejos.sql");
  assert.equal((await aplicarMigraciones(pool)).length, 0);
  for (const [ip, base, activo] of [
    [ipA, "Peruarbo", true],
    [ipB, "Moquegua", true],
    [revocado, "Espinar", false],
  ])
    await pool.query(
      "INSERT INTO transreport.dispositivos(id,nombre,base,token_hash,activo,ip) VALUES($1,$2,$3,$4,$5,$6)",
      [randomUUID(), "Tablet", base, hash(ip), activo, ip],
    );
  app = crearApp({
    modoAcceso: "red",
    trustProxy: "loopback",
    pool,
    almacen,
    logger: { error: (e) => logs.push(e) },
    limitar: false,
  });
});
after(async () => {
  await db?.close();
});
const ingreso = (placa = "B6Z714", extra = {}) => ({
  id: randomUUID(),
  base: "Peruarbo",
  placa,
  carreta: "",
  fecha: "2026-10-27T08:00",
  agente: "AB",
  conductor: "CONDUCTOR",
  dni: "12345678",
  kilometraje: 100,
  origen: "Origen",
  destino: "",
  operacion: "Operación",
  condicion: "Operativa",
  repuesto: "Presente",
  carga: "Sin carga",
  controles: [],
  ...extra,
});
const salida = (extra = {}) => ({
  fecha: "2026-10-27T10:00",
  agente: "CD",
  kilometraje: 120,
  destino: "Destino",
  controles: [],
  ...extra,
});
const independiente = (placa) => ({
  idNuevo: randomUUID(),
  identificacion: {
    base: "Peruarbo",
    placa,
    carreta: "",
    conductor: "OTRO CONDUCTOR",
    dni: "87654321",
    operacion: "Operación",
  },
  salida: salida(),
});
const cinco = () =>
  Object.keys(VISTAS).map((campo) => [campo, png, "foto.png"]);
function enviar(
  ruta,
  datos,
  { ip = ipA, clave = randomUUID(), archivos } = {},
) {
  let r = request(app)
    .post("/api" + ruta)
    .set("X-Forwarded-For", ip)
    .set("Idempotency-Key", clave);
  if (archivos) {
    r = r.field("datos", JSON.stringify(datos));
    for (const [campo, buffer, nombre] of archivos)
      r = r.attach(campo, buffer, nombre);
    return r;
  }
  return r.send(datos);
}
const obtener = (ruta, ip = ipA) =>
  request(app)
    .get("/api" + ruta)
    .set("X-Forwarded-For", ip);
const obtenerExcel = () => obtener('/vehiculos/exportar.xlsx').buffer(true).parse((res, cb) => {
  const chunks = [];
  res.on('data', chunk => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
});
const ok = (r) => {
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.registro;
};
const cuenta = async (tabla) =>
  Number(
    (
      await pool.query(
        `SELECT count(*)::integer AS n FROM transreport.${tabla}`,
      )
    ).rows[0].n,
  );

test("Backend completo de TransReport", async (t) => {
  await t.test("acceso, revocación, CORS y catálogo del ERP", async () => {
    assert.equal((await request(app).get("/health")).status, 200);
    assert.equal((await request(app).get("/api/personal")).status, 403);
    assert.equal((await request(app).get("/api/dispositivo")).status, 403);
    assert.equal((await obtener("/dispositivo", revocado)).status, 403);
    const dispositivo = await obtener("/dispositivo");
    assert.equal(dispositivo.status, 200);
    assert.deepEqual(Object.keys(dispositivo.body.dispositivo).sort(), [
      "base",
      "id",
      "nombre",
    ]);
    assert.equal(dispositivo.body.dispositivo.base, "Peruarbo");
    assert.equal(dispositivo.body.dispositivo.nombre, "Tablet");
    assert.equal(
      (await obtener("/dispositivo", ipB)).body.dispositivo.base,
      "Moquegua",
    );
    assert.equal((await obtener("/personal", revocado)).status, 403);
    assert.equal(
      (await obtener("/personal").set("Origin", "https://otro.test")).status,
      403,
    );
    const pre = await request(app)
      .options("/api/personal/ingresos")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST");
    assert.equal(pre.status, 204);
    assert.equal((await request(app).get('/api/catalogos/buscar/personal?q=1234')).status, 403);
    const sugerencias = await obtener('/catalogos/buscar/personal?q=1234');
    assert.equal(sugerencias.status, 200);
    assert.equal(sugerencias.body[0].dni, '12345678');
    const placas = await obtener('/catalogos/buscar/vehiculos?q=b6z-7');
    assert.equal(placas.body[0].placa, 'B6Z714');
    const r = await obtener("/catalogos/vehiculos/b6z-714");
    assert.equal(r.status, 200);
    assert.equal(r.body.vehiculo.cliente, "Cliente");
  });
  let unidad, entrada;
  await t.test(
    "vehículos: exige cinco fotos y datos completos antes de guardar",
    async () => {
      const prev = await cuenta("controles_vehiculos");
      assert.equal(
        (
          await enviar("/vehiculos/ingresos", ingreso(), {
            archivos: cinco().slice(0, 4),
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await enviar(
            "/vehiculos/ingresos",
            { ...ingreso(), dni: "123" },
            { archivos: cinco() },
          )
        ).status,
        422,
      );
      assert.equal(
        (
          await enviar(
            "/vehiculos/ingresos",
            { ...ingreso(), firmaIngreso: {} },
            { archivos: cinco() },
          )
        ).status,
        422,
      );
      assert.equal(await cuenta("controles_vehiculos"), prev);
    },
  );
  await t.test(
    "vehículos: ingreso enlaza el maestro y conserva fotos y checklist",
    async () => {
      entrada = ingreso();
      unidad = ok(
        await enviar("/vehiculos/ingresos", entrada, { archivos: cinco() }),
      );
      assert.equal(unidad.vehiculoPlaca, "B6Z714");
      assert.equal(unidad.estado, "En base");
      assert.equal(unidad.revision, 1);
      assert.equal(Object.keys(unidad.fotos).length, 5);
      assert.deepEqual(unidad.controles, []);
      assert.equal(await cuenta("movimientos_vehiculos"), 1);
      assert.equal(await cuenta("fotos_vehiculos"), 5);
      assert.equal(
        (await enviar("/vehiculos/ingresos", ingreso(), { archivos: cinco() }))
          .status,
        409,
      );
    },
  );
  await t.test(
    "vehículos: fechas, km, revisión y salida vinculada",
    async () => {
      for (const s of [
        salida({ kilometraje: 99 }),
        salida({ fecha: "2026-10-27T07:00" }),
      ])
        assert.equal(
          (
            await enviar(
              "/vehiculos/salidas",
              { idIngreso: unidad.id, revision: 1, salida: s },
              { archivos: cinco() },
            )
          ).status,
          422,
        );
      assert.equal(
        (
          await enviar(
            "/vehiculos/salidas",
            { idIngreso: unidad.id, revision: 2, salida: salida() },
            { archivos: cinco() },
          )
        ).status,
        409,
      );
      const r = ok(
        await enviar(
          "/vehiculos/salidas",
          { idIngreso: unidad.id, revision: 1, salida: salida() },
          { archivos: cinco() },
        ),
      );
      assert.equal(r.revision, 2);
      assert.equal(r.estado, "Salida registrada");
      assert.deepEqual(r.fotos, unidad.fotos);
      assert.equal(r.salida.kilometraje, 120);
    },
  );
  await t.test(
    "vehículos: salida independiente sin inventar datos de ingreso",
    async () => {
      const d = independiente("OLD123"),
        v = ok(await enviar("/vehiculos/salidas", d, { archivos: cinco() }));
      assert.equal(v.ingresoRegistrado, false);
      assert.equal(v.fecha, d.salida.fecha);
      for (const k of [
        "kilometraje",
        "fotos",
        "documentoIngreso",
        "firmaIngreso",
      ])
        assert.equal(k in v, false);
      assert.equal(
        (await enviar("/vehiculos/salidas", d, { archivos: cinco() })).status,
        409,
      );
    },
  );
  await t.test(
    "vehículos: salida independiente cierra ingreso abierto y protege idNuevo",
    async () => {
      const v = ok(
          await enviar("/vehiculos/ingresos", ingreso("LNK123"), {
            archivos: cinco(),
          }),
        ),
        d = independiente("LNK123");
      const cerrado = ok(
        await enviar("/vehiculos/salidas", d, { archivos: cinco() }),
      );
      assert.equal(cerrado.id, v.id);
      assert.equal(cerrado.conductor, "PERSONAL DEL ERP");
      assert.equal(cerrado.salida.conductor, "OTRO CONDUCTOR");
      assert.equal(
        (await enviar("/vehiculos/salidas", d, { archivos: cinco() })).status,
        409,
      );
    },
  );
  await t.test(
    "aislamiento entre bases en altas, cierres, consultas y archivos",
    async () => {
      assert.equal(
        (
          await enviar(
            "/vehiculos/ingresos",
            ingreso("BAD123", { base: "Moquegua" }),
            { archivos: cinco() },
          )
        ).status,
        403,
      );
      ok(
        await enviar(
          "/vehiculos/ingresos",
          ingreso("OTR123", { base: "Moquegua", dni: "87654321" }),
          { ip: ipB, archivos: cinco() },
        ),
      );
      assert.equal(
        (
          await enviar("/vehiculos/salidas", independiente("OTR123"), {
            archivos: cinco(),
          })
        ).status,
        409,
      );
      assert.equal((await obtener(`/vehiculos/${unidad.id}`, ipB)).status, 404);
      assert.equal(
        (await obtener(unidad.fotos.Frente.url.replace("/api", ""), ipB))
          .status,
        404,
      );
      const foto = await obtener(unidad.fotos.Frente.url.replace("/api", ""));
      assert.equal(foto.status, 200);
      assert.deepEqual(foto.body, png);
    },
  );
  let persona;
  await t.test(
    "personal: ingreso, duplicados y campos requeridos",
    async () => {
      const d = {
        fecha: "2026-10-27T08:00",
        nombre: "PERSONA",
        dni: "12345678",
        operacion: "Operación",
        motivo: "Trabajo",
        agente: "AB",
      };
      // El conductor del primer vehículo sigue dentro hasta marcar su salida de Personal.
      assert.equal((await enviar("/personal/ingresos", d)).status, 409);
      const auto = (await obtener(`/personal/${unidad.personalIngresoId}`)).body.registro;
      assert.equal(auto.vehiculoIngresoId, unidad.id);
      assert.equal(auto.estado, "En instalaciones");
      ok(await enviar("/personal/salidas-grupo", { personas: [{ id: auto.id, revision: auto.revision, salida: "2026-10-27T10:00" }] }));
      persona = ok(await enviar("/personal/ingresos", { ...d, fecha: "2026-10-27T11:00" }));
      assert.equal(
        (await obtener("/firmas/pendientes")).body.registros.length,
        1,
      );
      assert.equal(persona.personalId, 1);
      assert.equal(persona.base, "Peruarbo");
      assert.equal(persona.estado, "En instalaciones");
      assert.equal((await enviar("/personal/ingresos", d)).status, 409);
    },
  );
  await t.test(
    "personal: firma única, conformidad y documento capturado por el servidor",
    async () => {
      assert.equal(
        (
          await enviar(
            `/personal/${persona.id}/firma`,
            { revision: 1, conformidad: false },
            { archivos: [["firma", png, "firma.png"]] },
          )
        ).status,
        422,
      );
      const firmado = ok(
        await enviar(
          `/personal/${persona.id}/firma`,
          { revision: 1, conformidad: true },
          { archivos: [["firma", png, "firma.png"]] },
        ),
      );
      assert.equal(firmado.firmaIngreso.dni, "12345678");
      assert.equal(firmado.firmaIngreso.documentoFirmado.nombre, "PERSONAL DEL ERP");
      assert.equal(firmado.firmaIngreso.conformidad, true);
      assert.equal(
        (
          await enviar(
            `/personal/${persona.id}/firma`,
            { revision: 2, conformidad: true },
            { archivos: [["firma", png, "firma.png"]] },
          )
        ).status,
        409,
      );
      const cerrado = ok(
        await enviar(`/personal/${persona.id}/salida`, {
          revision: 2,
          salida: "2026-10-27T12:00",
        }),
      );
      assert.equal(cerrado.estado, "Salida registrada");
      assert.ok(cerrado.firmaIngreso);
      assert.equal(
        (await obtener("/firmas/pendientes")).body.registros.length,
        0,
      );
      assert.equal(
        (
          await enviar(`/personal/${persona.id}/salida`, {
            revision: 3,
            salida: "2026-10-27T12:00",
          })
        ).status,
        409,
      );
    },
  );
  const tercero = {
    fechaIngreso: "2026-10-27",
    fechaSalida: "2026-10-28",
    horaIngreso: "08:00",
    responsableSolicitud: "Solicitante",
    nombre: "TERCERO",
    dni: "87654321",
    empresa: "Empresa",
    responsableSitio: "Responsable",
    motivo: "Visita",
  };
  await t.test(
    "terceros: SCTR opcional, PDF descargable y salida real",
    async () => {
      const sin = ok(await enviar("/terceros/ingresos", tercero));
      assert.deepEqual(sin.sctr, []);
      ok(
        await enviar("/terceros/ingresos", tercero, {
          archivos: [["sctr", docx, "SCTR.docx"]],
        }),
      );
      const con = ok(
        await enviar("/terceros/ingresos", tercero, {
          archivos: [["sctr", pdf, "SCTR.pdf"]],
        }),
      );
      assert.equal(con.sctr.length, 1);
      const archivo = await obtener(con.sctr[0].url.replace("/api", ""));
      assert.equal(archivo.status, 200);
      assert.equal(archivo.headers["content-type"], "application/pdf");
      assert.match(archivo.headers["content-disposition"], /attachment/);
      assert.equal(
        (
          await enviar("/terceros/ingresos", tercero, {
            archivos: [["sctr", png, "imagen.png"]],
          })
        ).status,
        422,
      );
      assert.equal(
        ok(
          await enviar(`/terceros/${con.id}/salida`, {
            revision: 1,
            salida: "2026-10-27T12:00",
          }),
        ).estado,
        "Salida registrada",
      );
      assert.equal(
        (
          await enviar("/terceros/ingresos", {
            ...tercero,
            nombre: "UNO / DOS",
            dni: "12345678",
          })
        ).status,
        422,
      );
    },
  );
  let activo;
  const asset = () => ({
    fecha: "2026-10-27T08:00",
    movimiento: "Salida",
    nombre: "RESPONSABLE",
    area: "HSE",
    motivo: "Uso",
    documento: "Factura",
    numero: "F001",
    autoriza: "JEFE",
    retorna: "Sí",
    agente: "AB",
    bienes: [
      {
        descripcion: "Equipos",
        cantidad: 100,
        series: Array.from({ length: 100 }, (_, i) => `SERIE-${i}`),
      },
    ],
  });
  await t.test(
    "activos: bienes múltiples, sustento y series únicas",
    async () => {
      assert.equal((await enviar("/activos/movimientos", asset())).status, 422);
      const mal = asset();
      mal.bienes[0].series[1] = mal.bienes[0].series[0];
      assert.equal(
        (
          await enviar("/activos/movimientos", mal, {
            archivos: [["sustento", pdf, "factura.pdf"]],
          })
        ).status,
        422,
      );
      activo = ok(
        await enviar("/activos/movimientos", asset(), {
          archivos: [["sustento", pdf, "factura.pdf"]],
        }),
      );
      assert.equal(activo.estado, "Pendiente de retorno");
      assert.equal(activo.bienes[0].series.length, 100);
    },
  );
  await t.test(
    "activos: retorno 1 + 99, rechazo de series ya devueltas y revisiones antiguas",
    async () => {
      const bien = activo.bienes[0],
        base = {
          retorno: "2026-10-27T09:00",
          recibe: "AB",
          documentoRetorno: "F001",
        };
      let r = ok(
        await enviar(`/activos/${activo.id}/retornos`, {
          ...base,
          revision: 1,
          seleccion: { [bien.id]: { series: [bien.series[0]] } },
        }),
      );
      assert.equal(r.estado, "Pendiente de retorno");
      assert.equal(
        (
          await enviar(`/activos/${activo.id}/retornos`, {
            ...base,
            revision: 2,
            seleccion: { [bien.id]: { series: [bien.series[0]] } },
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await enviar(`/activos/${activo.id}/retornos`, {
            ...base,
            revision: 1,
            seleccion: { [bien.id]: { series: [] } },
          })
        ).status,
        409,
      );
      r = ok(
        await enviar(`/activos/${activo.id}/retornos`, {
          ...base,
          revision: 2,
          seleccion: { [bien.id]: { series: bien.series.slice(1) } },
        }),
      );
      assert.equal(r.estado, "Retornado");
      assert.equal(r.retornos.length, 2);
    },
  );
  await t.test(
    "activos sin series: no exceder saldo y cierre tras retorno total",
    async () => {
      const d = asset();
      d.bienes = [{ descripcion: "Cajas", cantidad: 3, series: [] }];
      const r = ok(
          await enviar("/activos/movimientos", d, {
            archivos: [["sustento", png, "guia.png"]],
          }),
        ),
        id = r.bienes[0].id;
      const devolver = (cantidad) => ({
        revision: 1,
        retorno: "2026-10-27T09:00",
        recibe: "AB",
        documentoRetorno: "F001",
        seleccion: { [id]: { cantidad } },
      });
      assert.equal(
        (await enviar(`/activos/${r.id}/retornos`, devolver(4))).status,
        422,
      );
      assert.equal(
        ok(await enviar(`/activos/${r.id}/retornos`, devolver(3))).estado,
        "Retornado",
      );
    },
  );
  await t.test(
    "llaves: recojo, duplicado, devolución y nuevo recojo sin firma",
    async () => {
      const d = {
        fecha: "2026-10-27T08:00",
        nombre: "RESPONSABLE",
        cargo: "Conductor",
        placa: "ABC123",
        agente: "AB",
      };
      const r = ok(await enviar("/llaves/recojos", d));
      assert.equal((await enviar("/llaves/recojos", d)).status, 409);
      assert.equal(
        (
          await enviar(`/llaves/${r.id}/devolucion`, {
            revision: 1,
            devolucionFecha: "2026-10-27T07:00",
            recibe: "CD",
          })
        ).status,
        422,
      );
      assert.equal(
        ok(
          await enviar(`/llaves/${r.id}/devolucion`, {
            revision: 1,
            devolucionFecha: "2026-10-27T10:00",
            recibe: "CD",
          }),
        ).estado,
        "Devuelta",
      );
      assert.equal(
        ok(await enviar("/llaves/recojos", d)).estado,
        "Fuera de garita",
      );
      assert.equal(
        (await enviar("/llaves/recojos", { ...d, firmaIngreso: {} })).status,
        422,
      );
    },
  );
  const relevo = {
    nombre: "AGENTE",
    pendientesAnterior: "Ninguno",
    incidentes: "Ninguno",
    movimientos: "Ninguno",
    equipos: "Conformes",
    acciones: "Ninguna",
    observaciones: "Sin observaciones",
  };
  await t.test(
    "relevos: siete campos obligatorios, novedades opcionales y base del dispositivo",
    async () => {
      const r = ok(await enviar("/relevos", relevo));
      assert.equal(r.novedades, "");
      assert.equal(r.base, "Peruarbo");
      assert.equal(r.estado, "Registrado");
      assert.equal(
        (await enviar("/relevos", { ...relevo, incidentes: "" })).status,
        422,
      );
    },
  );
  const ronda = {
    fecha: "2026-10-27T08:00",
    fin: "2026-10-27T09:00",
    tipo: "Programada",
    turno: "Día",
    nombre: "AGENTE",
  };
  await t.test(
    "rondas simplificadas: fotos, fechas y compatibilidad con envíos anteriores",
    async () => {
      assert.equal(
        ok(
          await enviar("/rondas", ronda, {
            archivos: [["evidencias", png, "foto.png"]],
          }),
        ).estado,
        "Registrada",
      );
      assert.equal(
        (
          await enviar(
            "/rondas",
            { ...ronda, turno: "Noche" },
            {
              archivos: Array.from({ length: 5 }, () => [
                "evidencias",
                png,
                "foto.png",
              ]),
            },
          )
        ).status,
        422,
      );
      assert.equal(
        ok(
          await enviar(
            "/rondas",
            {
              ...ronda,
              turno: "Noche",
              zona: "Perímetro",
              hallazgos: "Revisar luz",
              verificaciones: ["Portones"],
              pendientes: "Revisar luz",
            },
            {
              archivos: Array.from({ length: 6 }, () => [
                "evidencias",
                png,
                "foto.png",
              ]),
            },
          ),
        ).estado,
        "Con pendientes",
      );
      assert.equal(
        (
          await enviar(
            "/rondas",
            { ...ronda, fin: "2026-10-27T07:00" },
            { archivos: [["evidencias", png, "foto.png"]] },
          )
        ).status,
        422,
      );
    },
  );
  await t.test(
    "idempotencia: misma operación sin duplicar, clave reutilizada y doble envío",
    async () => {
      const clave = randomUUID(),
        antes = await cuenta("registros");
      const d = { ...relevo, nombre: "IDEMPOTENTE" };
      const ambos = await Promise.all([
        enviar("/relevos", d, { clave }),
        enviar("/relevos", d, { clave }),
      ]);
      assert.deepEqual(ambos.map((r) => r.status).sort(), [200, 201]);
      assert.equal(await cuenta("registros"), antes + 1);
      assert.equal(
        (await enviar("/relevos", { ...d, nombre: "OTRO" }, { clave })).status,
        409,
      );
    },
  );
  await t.test(
    "listados paginados, detalle, resumen y exportación CSV",
    async () => {
      for (const tipo of [
        "vehiculos",
        "personal",
        "terceros",
        "activos",
        "llaves",
        "relevos",
        "rondas",
      ]) {
        const r = await obtener(`/${tipo}?limite=1`);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.registros.length, 1);
        const detail = await obtener(`/${tipo}/${r.body.registros[0].id}`);
        assert.equal(detail.status, 200);
        if (r.body.siguiente)
          assert.equal(
            (await obtener(`/${tipo}?limite=1&cursor=${r.body.siguiente}`))
              .status,
            200,
          );
        assert.equal((await obtener(`/${tipo}/exportar.csv`)).status, 200);
      }
      assert.equal((await obtener("/resumen")).status, 200);
      assert.equal((await obtener("/relevos?cursor=incorrecto")).status, 400);
      assert.equal((await obtener("/relevos?limite=100000")).status, 422);
      assert.equal(
        (await obtener("/vehiculos?buscar=B6Z&estado=Salida%20registrada")).body
          .registros.length,
        1,
      );
    },
  );
  await t.test(
    "archivos inválidos, fechas imposibles, contenido JSON y tamaño",
    async () => {
      assert.equal(
        (
          await enviar(
            "/vehiculos/ingresos",
            ingreso("BAD123", { fecha: "2026-02-30T08:00" }),
            { archivos: cinco() },
          )
        ).status,
        422,
      );
      assert.equal(
        (
          await enviar("/rondas", ronda, {
            archivos: [["evidencias", Buffer.from("texto"), "falsa.png"]],
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await enviar("/rondas", ronda, {
            archivos: [
              ["evidencias", Buffer.alloc(5 * 1024 * 1024 + 1), "grande.png"],
            ],
          })
        ).status,
        413,
      );
      assert.equal(
        (
          await request(app)
            .post("/api/relevos")
            .set("X-Forwarded-For", ipA)
            .set("Idempotency-Key", randomUUID())
            .set("Content-Type", "application/json")
            .send("{")
        ).status,
        400,
      );
    },
  );
  await t.test(
    "reintento multipart conserva identidad aunque cambie el orden de campos",
    async () => {
      const d = ingreso("ORD123"),
        clave = randomUUID();
      ok(await enviar("/vehiculos/ingresos", d, { clave, archivos: cinco() }));
      assert.equal(
        (
          await enviar("/vehiculos/ingresos", d, {
            clave,
            archivos: cinco().reverse(),
          })
        ).status,
        200,
      );
    },
  );
  await t.test(
    "Excel contiene bienes y las cien series sin depender de CSV",
    async () => {
      const r = await obtener("/activos/exportar.xlsx")
        .buffer(true)
        .parse((res, cb) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => cb(null, Buffer.concat(chunks)));
        });
      assert.equal(r.status, 200);
      const libro = new ExcelJS.Workbook();
      await libro.xlsx.load(r.body);
      assert.ok(libro.getWorksheet("Registros"));
      assert.ok(libro.getWorksheet("Retornos"));
      assert.ok(libro.getWorksheet("Series").rowCount >= 101);
      assert.ok(libro.getWorksheet("Series devueltas").rowCount >= 101);
    },
  );
  await t.test(
    "URLs de Cloudinary para imágenes y Word son firmadas y mantienen su extensión",
    () => {
      cloudinary.config({
        cloud_name: "prueba",
        api_key: "prueba",
        api_secret: "secreto-de-prueba",
      });
      const proveedor = crearAlmacenCloudinary(cloudinary);
      for (const f of [
        {
          public_id: "transreport/adjuntos/prueba",
          recurso: "image",
          formato: "png",
        },
        {
          public_id: "transreport/adjuntos/prueba.docx",
          recurso: "raw",
          formato: "docx",
        },
      ]) {
        const url = new URL(proveedor.direccion(f));
        assert.equal(url.protocol, "https:");
        assert.match(url.pathname, /authenticated\/s--/);
        assert.ok(!url.href.includes("secreto-de-prueba"));
        assert.ok(url.pathname.endsWith("." + f.formato));
      }
    },
  );
  await t.test(
    "fallo de archivo revierte cabecera, movimiento y referencias y elimina intentos",
    async () => {
      const prev = await cuenta("controles_vehiculos"),
        media = subidos.size;
      fallarFoto = intentos + 3;
      assert.equal(
        (
          await enviar("/vehiculos/ingresos", ingreso("UPL123"), {
            archivos: cinco(),
          })
        ).status,
        502,
      );
      fallarFoto = 0;
      assert.equal(await cuenta("controles_vehiculos"), prev);
      assert.equal(subidos.size, media);
    },
  );
  await t.test(
    "fallo SQL tras subir fotos permite reintentar sin dejar registros parciales",
    async () => {
      const d = ingreso("SQL123"),
        clave = randomUUID(),
        media = subidos.size;
      fallarEvento = true;
      assert.equal(
        (await enviar("/vehiculos/ingresos", d, { clave, archivos: cinco() }))
          .status,
        500,
      );
      fallarEvento = false;
      assert.equal(subidos.size, media);
      ok(await enviar("/vehiculos/ingresos", d, { clave, archivos: cinco() }));
    },
  );
  await t.test(
    "COMMIT aplicado sin respuesta preserva fotos y se recupera con la misma clave",
    async () => {
      const d = ingreso("CMT123"),
        clave = randomUUID(),
        n = borrados.length;
      fallarCommit = true;
      assert.equal(
        (await enviar("/vehiculos/ingresos", d, { clave, archivos: cinco() }))
          .status,
        503,
      );
      assert.equal(borrados.length, n);
      const subidas = intentos;
      assert.equal(
        (await enviar("/vehiculos/ingresos", d, { clave, archivos: cinco() }))
          .status,
        200,
      );
      assert.equal(intentos, subidas);
    },
  );
  await t.test("el ingreso guarda el ID de cliente / operación seleccionado", async () => {
    const r = await enviar("/vehiculos/ingresos", ingreso("OPR123", { operacion: "Cliente - Operación", clienteOperacionId: 1 }), { archivos: cinco() });
    assert.equal(r.status, 201);
    const filas = await pool.query("SELECT cliente_operacion_id FROM transreport.controles_vehiculos WHERE placa=$1", ["OPR123"]);
    assert.equal(filas.rows[0].cliente_operacion_id, 1);
  });
  await t.test(
    "fallo de limpieza se registra sin perder el error original",
    async () => {
      fallarFoto = intentos + 1;
      fallarBorrado = true;
      assert.equal(
        (
          await enviar("/vehiculos/ingresos", ingreso("DEL123"), {
            archivos: cinco(),
          })
        ).status,
        502,
      );
      fallarFoto = 0;
      fallarBorrado = false;
      assert.ok(logs.some((e) => e.codigo === "ARCHIVO_PENDIENTE_LIMPIEZA"));
    },
  );
});


test('accesos de personal: grupo, idempotencia, duplicados y salidas', async () => {
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo,estado,cargo,area) VALUES (100,'10000000','AGENTE SP','Activo','AGENTE DE SEGURIDAD PATRIMONIAL','SEGURIDAD PATRIMONIAL'),(101,'10000001','PERSONA UNO','Activo','CONDUCTOR','OPERACIONES'),(102,'10000002','PERSONA DOS','Activo','CONDUCTOR','OPERACIONES')");
  const accesoId = randomUUID();
  const creado = await enviar('/personal/accesos', { id: accesoId, fechaProgramada:'2026-11-19T07:00',motivo:'Inicio de jornada',agenteId:100 });
  assert.equal(creado.status,201,JSON.stringify(creado.body));
  assert.equal((await obtener('/personal/accesos')).body.accesos.some(x=>x.id===accesoId),true);
  assert.equal((await obtener('/personal/catalogo')).body.personas.some(x=>x.dni==='10000001'),true);
  const id1=randomUUID(), id2=randomUUID(), clave=randomUUID();
  const grupo={agenteId:100,personas:[{id:id1,dni:'10000001',fecha:'2026-11-19T12:00:01Z'},{id:id2,dni:'10000002',fecha:'2026-11-19T12:00:35Z'}]};
  const ing=await enviar(`/personal/accesos/${accesoId}/ingresos`,grupo,{clave});
  assert.equal(ing.status,201,JSON.stringify({body:ing.body,logs:logs.slice(-3)}));
  assert.equal((await enviar(`/personal/accesos/${accesoId}/ingresos`,grupo,{clave})).status,200);
  const disponiblesDurante=(await obtener('/personal/catalogo')).body.personas.map(x=>x.dni);
  assert.equal(disponiblesDurante.includes('10000001'),false);
  assert.equal(disponiblesDurante.includes('10000002'),false);
  const a=(await obtener(`/personal/${id1}`)).body.registro, b=(await obtener(`/personal/${id2}`)).body.registro;
  assert.equal(a.fecha,'2026-11-19T12:00:01Z');assert.equal(b.fecha,'2026-11-19T12:00:35Z');assert.equal(a.estado,'En instalaciones');
  assert.equal((await enviar(`/personal/accesos/${accesoId}/ingresos`,{agenteId:100,personas:[{...grupo.personas[0],id:randomUUID()}]})).status,409);
  const invalida=await enviar('/personal/salidas-grupo',{personas:[{id:id1,revision:a.revision,salida:'2026-11-19T18:00:01Z'},{id:'ffffffff-ffff-4fff-8fff-ffffffffffff',revision:1,salida:'2026-11-19T18:00:01Z'}]});
  assert.equal(invalida.status,404);
  assert.equal((await obtener(`/personal/${id1}`)).body.registro.estado,'En instalaciones');
  assert.equal((await obtener('/firmas/pendientes')).body.registros.some(x=>x.id===id1),false);
  const cierre=await enviar('/personal/salidas-grupo',{personas:[{id:id1,revision:a.revision,salida:'2026-11-19T18:00:01Z'},{id:id2,revision:b.revision,salida:'2026-11-19T18:01:01Z'}]});
  assert.equal(cierre.status,201,JSON.stringify(cierre.body));
  assert.equal((await obtener(`/personal/${id1}`)).body.registro.estado,'Salida registrada');
  assert.equal((await obtener(`/personal/${id2}`)).body.registro.estado,'Salida registrada');
  assert.equal((await obtener('/personal/catalogo')).body.personas.some(x=>x.dni==='10000001'),true);
  const inmediatoId=randomUUID(), claveInmediato=randomUUID(), personaId=randomUUID();
  const inmediato={id:inmediatoId,fechaProgramada:'2026-11-19T19:00:00Z',motivo:'Visita imprevista',agenteId:100,personas:[{id:personaId,dni:'10000001',fecha:'2026-11-19T19:00:10Z'}]};
  const registrado=await enviar('/personal/ingresos-inmediatos',inmediato,{clave:claveInmediato});
  assert.equal(registrado.status,201,JSON.stringify(registrado.body));
  assert.equal((await enviar('/personal/ingresos-inmediatos',inmediato,{clave:claveInmediato})).status,200);
  assert.equal((await obtener('/personal/accesos')).body.accesos.some(x=>x.id===inmediatoId),false);
  assert.equal((await obtener(`/personal/${personaId}`)).body.registro.fechaProgramada,undefined);
  assert.equal((await obtener('/personal/catalogo')).body.personas.some(x=>x.dni==='10000001'),false);
  const fallidoId=randomUUID();
  assert.equal((await enviar('/personal/ingresos-inmediatos',{...inmediato,id:fallidoId,personas:[{...inmediato.personas[0],id:randomUUID()}]})).status,409);
  assert.equal((await pool.query('SELECT count(*)::int AS total FROM transreport.personal_accesos WHERE id=$1',[fallidoId])).rows[0].total,0);
});


test('el supervisor solicitado registra accesos y entradas sin habilitar a otros supervisores', async () => {
  // DNI e identificadores de prueba: no representan datos reales del personal.
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo,estado,cargo,area) VALUES (103,'90000103','CAYRO RAMIREZ, EDWIN MARCE','Activo','SUPERVISOR DE SEGURIDAD PATRIMONIAL','SEGURIDAD PATRIMONIAL'),(104,'90000104','OTRO SUPERVISOR','Activo','SUPERVISOR DE SEGURIDAD PATRIMONIAL','SEGURIDAD PATRIMONIAL'),(105,'90000105','PERSONA DE PRUEBA','Activo','CONDUCTOR','OPERACIONES')");
  const accesoId = randomUUID();
  const acceso = await enviar('/personal/accesos', {id:accesoId,fechaProgramada:'2026-11-19T07:00',motivo:'Ingreso',agenteId:103});
  assert.equal(acceso.status,201,JSON.stringify(acceso.body));
  const ingreso = await enviar(`/personal/accesos/${accesoId}/ingresos`, {agenteId:103,personas:[{id:randomUUID(),dni:'90000105',fecha:'2026-11-19T12:00:00Z'}]});
  assert.equal(ingreso.status,201,JSON.stringify(ingreso.body));
  const otro = await enviar('/personal/accesos', {id:randomUUID(),fechaProgramada:'2026-11-19T07:00',motivo:'Ingreso',agenteId:104});
  assert.equal(otro.status,400);
  await pool.query("UPDATE public.personal SET estado='Inactivo' WHERE id=103");
  const inactivo = await enviar('/personal/accesos', {id:randomUUID(),fechaProgramada:'2026-11-19T07:00',motivo:'Ingreso',agenteId:103});
  assert.equal(inactivo.status,400);
});

test('la supervisora HSE solicitada registra accesos e ingresos sin habilitar a otros supervisores HSE', async () => {
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo,estado,cargo,area) VALUES (106,'90000106','CABRERA HUAMANI, ELIANA ELIZABETH','Activo','SUPERVISOR DE HSE','HSE'),(107,'90000107','OTRO SUPERVISOR HSE','Activo','SUPERVISOR DE HSE','HSE'),(108,'90000108','PERSONA HSE DE PRUEBA','Activo','CONDUCTOR','OPERACIONES')");
  const accesoId = randomUUID();
  const acceso = await enviar('/personal/accesos', {id:accesoId,fechaProgramada:'2026-11-19T07:00',motivo:'Ingreso',agenteId:106});
  assert.equal(acceso.status,201,JSON.stringify(acceso.body));
  const ingreso = await enviar(`/personal/accesos/${accesoId}/ingresos`, {agenteId:106,personas:[{id:randomUUID(),dni:'90000108',fecha:'2026-11-19T12:00:00Z'}]});
  assert.equal(ingreso.status,201,JSON.stringify(ingreso.body));
  assert.equal((await enviar('/personal/accesos', {id:randomUUID(),fechaProgramada:'2026-11-19T07:00',motivo:'Ingreso',agenteId:107})).status,400);
  await pool.query("UPDATE public.personal SET estado='Inactivo' WHERE id=106");
  assert.equal((await enviar('/personal/accesos', {id:randomUUID(),fechaProgramada:'2026-11-19T07:00',motivo:'Ingreso',agenteId:106})).status,400);
});

test('relevo nuevo sin observaciones conserva varios equipos y acepta el formato anterior', async () => {
  const actual = { nombre:'AGENTE RELEVO', pendientesAnterior:'Sin pendientes', novedades:'', incidentes:'Sin incidentes', movimientos:'Visita de proveedor', equipos:'Radio de comunicaci\u00f3n\nLinterna', acciones:'Verificar ingreso' };
  const creado = await enviar('/relevos',actual);
  assert.equal(creado.status,201,JSON.stringify(creado.body));
  assert.equal(creado.body.registro.equipos,actual.equipos);
  assert.equal(creado.body.registro.observaciones,'');
  const anterior = await enviar('/relevos',{...actual,observaciones:'Dato hist\u00f3rico'});
  assert.equal(anterior.status,201);
  assert.equal(anterior.body.registro.observaciones,'Dato hist\u00f3rico');
});

test('ingreso con desviación conserva descripción e imágenes y valida sus datos', async () => {
  const fotos=[...cinco(),['espejo1',png,'espejo1.png'],['espejo2',png,'espejo2.png']];
  const sinDescripcion=await enviar('/vehiculos/ingresos',ingreso('DVN001',{incluyeEspejos:true,desviacion:'Sí'}),{archivos:fotos});
  assert.ok(sinDescripcion.status>=400);
  const entrada=ingreso('DVN001',{incluyeEspejos:true,desviacion:'Sí',descripcionDesviacion:'Espejo dañado'});
  const r=ok(await enviar('/vehiculos/ingresos',entrada,{archivos:[...fotos,['evidencias',png,'desviacion.png']]}));
  assert.equal(r.fotosDesviacion.length,1);
  const detalle=(await obtener(`/vehiculos/${r.id}`)).body.registro;
  assert.equal(detalle.descripcionDesviacion,'Espejo dañado');
  assert.equal(detalle.fotosDesviacion.length,1);
  const excel = await obtenerExcel();
  assert.equal(excel.status, 200);
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(excel.body);
  const filas = libro.getWorksheet('Archivos').getSheetValues();
  assert.ok(filas.some(fila => fila?.includes(r.fotosDesviacion[0].id)));
  const noPermitido=await enviar('/vehiculos/ingresos',ingreso('DVN002',{desviacion:'No'}),{archivos:[...cinco(),['evidencias',png,'foto.png']]});
  assert.ok(noPermitido.status>=400);
});

test('salidas con fotos de espejos y desviaciones conservan el ingreso y sus evidencias', async () => {
  const entrada=ok(await enviar('/vehiculos/ingresos',ingreso('SLD001'),{archivos:cinco()}));
  const fotos=[...cinco(),['espejo1',png,'espejo1.png'],['espejo2',png,'espejo2.png'],['evidencias',png,'desviacion.png']];
  const s=salida({incluyeEspejos:true,desviacion:'Sí',descripcionDesviacion:'Espejo rayado'});
  const r=ok(await enviar('/vehiculos/salidas',{idIngreso:entrada.id,revision:entrada.revision,salida:s},{archivos:fotos}));
  assert.equal(Object.keys(r.fotos).length,5); assert.equal(Object.keys(r.salida.fotos).length,7);
  assert.equal(r.salida.fotosDesviacion.length,1);
  const detalle=(await obtener(`/vehiculos/${r.id}`)).body.registro;
  assert.equal(detalle.salida.descripcionDesviacion,'Espejo rayado');
  assert.ok(detalle.salida.fotos['Espejos 1'].id);
  assert.equal(detalle.salida.fotosDesviacion.length,1);
  const excel = await obtenerExcel();
  assert.equal(excel.status, 200);
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(excel.body);
  assert.ok(libro.getWorksheet('Archivos').getSheetValues().some(fila => fila?.includes(r.salida.fotosDesviacion[0].id)));
  const libre=independiente('SLD002');libre.salida=salida({incluyeEspejos:true,desviacion:'Sí',descripcionDesviacion:'Daño'});
  const sinFoto=await enviar('/vehiculos/salidas',libre,{archivos:cinco()}); assert.ok(sinFoto.status>=400);
  const independienteGuardado=ok(await enviar('/vehiculos/salidas',libre,{archivos:fotos}));
  assert.equal(independienteGuardado.ingresoRegistrado,false);assert.equal(independienteGuardado.salida.fotosDesviacion.length,1);
  const anterior=ok(await enviar('/vehiculos/salidas',independiente('SLD003'),{archivos:cinco()}));
  assert.equal(Object.keys(anterior.salida.fotos).length,5);
});

test("vehículos guardan kilometraje y hasta cuatro fotos de espejos en ingreso y salida", async () => {
  const foto = (campo) => [campo, png, `${campo}.png`];
  const vistas = [...cinco(), foto("fotoKilometraje")];
  const espejos = [1, 2, 3, 4].map((i) => foto(`espejo${i}`));
  const entrada = ingreso("KMT001", {
    incluyeEspejos: true,
    desviacion: "Sí",
    descripcionDesviacion: "Daño registrado",
  });
  const archivos = [...vistas, ...espejos];
  const quinto = await enviar("/vehiculos/ingresos", entrada, {
    archivos: [...archivos, foto("espejo5")],
  });
  assert.equal(quinto.status, 400);
  const duplicada = await enviar("/vehiculos/ingresos", entrada, {
    archivos: [...archivos, foto("fotoKilometraje")],
  });
  assert.equal(duplicada.status, 400);
  const conUna = ok(await enviar("/vehiculos/ingresos", ingreso("KMT002", { incluyeEspejos: true }), {
    archivos: [...vistas, espejos[0]],
  }));
  assert.ok(conUna.fotos["Espejos 1"].id);
  assert.equal(conUna.fotos["Espejos 2"], undefined);
  const sinMinimoSalida = await enviar("/vehiculos/salidas", {
    idIngreso: conUna.id, revision: conUna.revision, salida: salida({ incluyeEspejos: true }),
  }, { archivos: [...vistas, espejos[0]] });
  assert.equal(sinMinimoSalida.status, 422);
  assert.match(sinMinimoSalida.body.mensaje, /espejo2/);

  const evidencias = Array.from({ length: 10 }, (_, i) => ["evidencias", png, `evidencia-${i}.png`]);
  const registrado = ok(await enviar("/vehiculos/ingresos", entrada, {
    archivos: [...archivos, ...evidencias],
  }));
  assert.equal(registrado.fotosDesviacion.length, 10);
  assert.ok(registrado.fotos.Kilometraje.id);
  assert.ok(registrado.fotos["Espejos 4"].id);

  const cerrado = ok(await enviar("/vehiculos/salidas", {
    idIngreso: registrado.id,
    revision: registrado.revision,
    salida: salida({ incluyeEspejos: true }),
  }, { archivos }));
  const detalle = (await obtener(`/vehiculos/${cerrado.id}`)).body.registro;
  for (const fotos of [detalle.fotos, detalle.salida.fotos]) {
    assert.equal(Object.keys(fotos).length, 10);
    assert.ok(fotos.Kilometraje.id);
    assert.ok(fotos["Espejos 3"].id);
    assert.ok(fotos["Espejos 4"].id);
  }
  assert.notEqual(detalle.fotos.Kilometraje.id, detalle.salida.fotos.Kilometraje.id);
});

test('filtros y exportación usan fecha operativa en hora de Perú, incluso en vehículos históricos', async () => {
  const dato = { nombre:'FECHA OPERATIVA', pendientesAnterior:'Sin pendientes', novedades:'', incidentes:'Sin incidentes', movimientos:'Sin movimientos', equipos:'Radio', acciones:'Revisión' };
  const local = ok(await enviar('/relevos', { ...dato, fecha:'2023-02-01T23:30' }));
  const iso = ok(await enviar('/relevos', { ...dato, fecha:'2023-02-02T04:45:00Z' }));
  const siguiente = ok(await enviar('/relevos', { ...dato, fecha:'2023-02-02T05:00:00Z' }));
  const consulta = await obtener('/relevos?desde=2023-02-01&hasta=2023-02-01');
  assert.equal(consulta.status, 200, JSON.stringify(consulta.body));
  const ids = consulta.body.registros.map(r => r.id);
  assert.ok(ids.includes(local.id));
  assert.ok(ids.includes(iso.id));
  assert.ok(!ids.includes(siguiente.id));
  const csv = await obtener('/relevos/exportar.csv?desde=2023-02-01&hasta=2023-02-01');
  assert.ok(csv.text.includes(local.id));
  assert.ok(!csv.text.includes(siguiente.id));

  const vehiculo = ok(await enviar('/vehiculos/ingresos', ingreso('HIS123', {fecha:'2023-02-01T10:00'}), {archivos:cinco()}));
  await pool.query('UPDATE transreport.controles_vehiculos SET datos=NULL WHERE id=$1', [vehiculo.id]);
  const historicos = await obtener('/vehiculos?desde=2023-02-01&hasta=2023-02-01');
  assert.equal(historicos.status, 200, JSON.stringify(historicos.body));
  assert.ok(historicos.body.registros.some(r => r.id === vehiculo.id));
  const invalida = await pool.query("SELECT transreport.fecha_movimiento('2023-02-30T10:00') AS fecha");
  assert.equal(invalida.rows[0].fecha, null);
});

test("ingreso vehicular sin espejos registra al conductor una sola vez y permite su salida de Personal", async () => {
  const dni = "90000901";
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo) VALUES (901,$1,'CONDUCTOR DE PRUEBA')", [dni]);
  const datos = ingreso("AUT001", { dni, incluyeEspejos: true, desviacion: "No" });
  const clave = randomUUID();
  const archivos = cinco();
  const fallo = await enviar("/vehiculos/ingresos", datos, { archivos: archivos.slice(0, 4) });
  assert.equal(fallo.status, 422);
  fallarFoto = intentos + 1;
  try {
    const fallido = await enviar("/vehiculos/ingresos", datos, { archivos, clave });
    assert.equal(fallido.status, 502);
  } finally { fallarFoto = 0; }
  const listar = async (ip = ipA) => (await obtener(`/personal?estado=En%20instalaciones&buscar=${dni}`, ip)).body.registros;
  assert.equal((await listar()).length, 0);
  assert.equal((await obtener(`/vehiculos/${datos.id}`)).status, 404);

  const vehiculo = ok(await enviar("/vehiculos/ingresos", datos, { archivos, clave }));
  assert.equal(Object.keys(vehiculo.fotos).length, 5);
  assert.equal((await enviar("/vehiculos/ingresos", datos, { archivos, clave })).status, 200);
  const [persona] = await listar();
  assert.equal((await listar()).length, 1);
  assert.equal(persona.id, vehiculo.personalIngresoId);
  assert.equal(persona.vehiculoIngresoId, vehiculo.id);
  assert.equal(persona.fecha, datos.fecha);
  assert.equal(persona.base, datos.base);
  assert.equal(persona.nombre, "CONDUCTOR DE PRUEBA");
  assert.equal(persona.agente, datos.agente);
  assert.equal(persona.placa, "AUT-001");
  assert.equal(persona.motivo, "Ingreso de vehículo");
  assert.equal(persona.firmaIngreso, undefined);
  assert.equal((await obtener("/firmas/pendientes")).body.registros.some(p => p.id === persona.id), false);
  assert.equal((await listar(ipB)).length, 0);

  const otro = ok(await enviar("/vehiculos/ingresos", ingreso("AUT002", { dni, fecha: "2026-10-27T09:00" }), { archivos }));
  assert.equal(otro.personalIngresoId, persona.id);
  assert.equal((await listar()).length, 1);
  assert.equal((await listar())[0].fecha, datos.fecha);
  const otraBase = await enviar("/vehiculos/ingresos", ingreso("AUT003", { dni, base: "Moquegua" }), { archivos, ip: ipB });
  assert.equal(otraBase.status, 409);
  assert.equal((await listar(ipB)).length, 0);

  // Los clientes antiguos no confirman el DNI de salida: no presumir que es el de ingreso.
  const salidaAntigua = ok(await enviar("/vehiculos/salidas", { idIngreso: vehiculo.id, revision: vehiculo.revision, salida: salida() }, { archivos }));
  assert.equal(salidaAntigua.salida.estadoPersonal, "DNI_NO_CONFIRMADO");
  assert.equal((await listar()).length, 1);
  ok(await enviar("/personal/salidas-grupo", { personas: [{ id: persona.id, revision: persona.revision, salida: "2026-10-27T10:00" }] }));
  assert.equal((await listar()).length, 0);
  const reingreso = ok(await enviar("/vehiculos/ingresos", ingreso("AUT004", { dni, fecha: "2026-10-27T11:00" }), { archivos }));
  assert.notEqual(reingreso.personalIngresoId, persona.id);
  assert.equal((await listar()).length, 1);
});

test("ingreso vehicular reutiliza también un ingreso manual abierto sin modificarlo", async () => {
  const dni = "90000902";
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo) VALUES (902,$1,'OTRO CONDUCTOR DE PRUEBA')", [dni]);
  const manual = ok(await enviar("/personal/ingresos", {
    fecha: "2026-10-27T07:00", nombre: "CONDUCTOR", dni, operacion: "Operación", motivo: "Trabajo", agente: "AB",
  }));
  const vehiculo = ok(await enviar("/vehiculos/ingresos", ingreso("AUT005", { dni }), { archivos: cinco() }));
  assert.equal(vehiculo.personalIngresoId, manual.id);
  const vigente = (await obtener(`/personal/${manual.id}`)).body.registro;
  assert.deepEqual(vigente, manual);
});

test("la salida por DNI cierra al conductor real aunque cambie de vehículo", async () => {
  const dniA = "90000911", dniB = "90000912";
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo) VALUES (911,$1,'CONDUCTOR A'),(912,$2,'CONDUCTOR B')", [dniA,dniB]);
  const archivos = cinco();
  const a = ok(await enviar("/vehiculos/ingresos", ingreso("CAM001", { dni: dniA }), { archivos }));
  const b = ok(await enviar("/vehiculos/ingresos", ingreso("CAM002", { dni: dniB }), { archivos }));
  const clave = randomUUID();
  const cierreA = { idIngreso: b.id, revision: b.revision, salida: salida({ dni: dniA, conductor: "CONDUCTOR A" }) };
  const salidaA = ok(await enviar("/vehiculos/salidas", cierreA, { archivos, clave }));
  assert.equal(salidaA.dni, dniB); // No cambia el conductor del ingreso vehicular.
  assert.equal(salidaA.salida.dni, dniA);
  assert.equal(salidaA.salida.estadoPersonal, "REGISTRADA");
  assert.equal(salidaA.salida.personalIngresoId, a.personalIngresoId);
  const personalA = (await obtener(`/personal/${a.personalIngresoId}`)).body.registro;
  const personalB = (await obtener(`/personal/${b.personalIngresoId}`)).body.registro;
  assert.equal(personalA.estado, "Salida registrada");
  assert.equal(personalA.salida, cierreA.salida.fecha);
  assert.equal(personalA.vehiculoIngresoId, a.id);
  assert.equal(personalA.vehiculoSalidaId, b.id);
  assert.equal(personalA.placa, "CAM-001");
  assert.equal(personalA.placaSalida, "CAM-002");
  assert.equal(personalA.agenteSalida, cierreA.salida.agente);
  assert.equal(personalB.estado, "En instalaciones");
  assert.equal((await obtener(`/vehiculos/${a.id}`)).body.registro.estado, "En base");
  assert.equal((await obtener(`/personal?estado=En%20instalaciones&buscar=${dniA}`)).body.registros.length, 0);

  const cierreB = ok(await enviar("/vehiculos/salidas", {
    idIngreso: a.id, revision: a.revision, salida: salida({ dni: dniB, conductor: "CONDUCTOR B" }),
  }, { archivos }));
  assert.equal(cierreB.salida.personalIngresoId, b.personalIngresoId);
  assert.equal((await obtener(`/personal/${b.personalIngresoId}`)).body.registro.placaSalida, "CAM-001");

  // Reintentar la operación anterior no debe cerrar un ingreso personal nuevo.
  const reingreso = ok(await enviar("/vehiculos/ingresos", ingreso("CAM002", { dni: dniA, fecha: "2026-10-27T11:00" }), { archivos }));
  assert.notEqual(reingreso.personalIngresoId, a.personalIngresoId);
  const reintento = await enviar("/vehiculos/salidas", cierreA, { archivos, clave });
  assert.equal(reintento.status, 200);
  assert.equal(reintento.body.registro.salida.personalIngresoId, a.personalIngresoId);
  assert.equal((await obtener(`/personal/${reingreso.personalIngresoId}`)).body.registro.estado, "En instalaciones");
  assert.equal((await obtener(`/personal/${a.personalIngresoId}`)).body.registro.revision, 2);
});

test("salida con el mismo conductor: rollback conjunto, confirmación única y salida de la lista", async () => {
  const dni = "90000913";
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo) VALUES (913,$1,'CONDUCTOR C')", [dni]);
  const archivos = cinco();
  const entrada = ok(await enviar("/vehiculos/ingresos", ingreso("MIS001", { dni }), { archivos }));
  const datos = { idIngreso: entrada.id, revision: entrada.revision, salida: salida({ dni, conductor: "CONDUCTOR C" }) };
  const clave = randomUUID();
  fallarFoto = intentos + 1;
  try {
    const fallo = await enviar("/vehiculos/salidas", datos, { archivos, clave });
    assert.equal(fallo.status, 502);
  } finally { fallarFoto = 0; }
  assert.equal((await obtener(`/personal/${entrada.personalIngresoId}`)).body.registro.estado, "En instalaciones");
  assert.equal((await obtener(`/vehiculos/${entrada.id}`)).body.registro.estado, "En base");
  const vehiculo = ok(await enviar("/vehiculos/salidas", datos, { archivos, clave }));
  assert.equal(vehiculo.salida.estadoPersonal, "REGISTRADA");
  const persona = (await obtener(`/personal/${entrada.personalIngresoId}`)).body.registro;
  assert.equal(persona.vehiculoSalidaId, entrada.id);
  assert.equal(persona.estado, "Salida registrada");
  assert.equal(persona.revision, 2);
  assert.equal((await enviar("/vehiculos/salidas", datos, { archivos, clave })).status, 200);
  assert.equal((await obtener(`/personal?estado=En%20instalaciones&buscar=${dni}`)).body.registros.length, 0);
  assert.equal((await enviar("/personal/salidas-grupo", { personas: [{ id: persona.id, revision: persona.revision, salida: datos.salida.fecha }] })).status, 409);
});

test("salida independiente cierra ingreso manual y conserva firma e historial personal", async () => {
  const dni = "90000914";
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo) VALUES (914,$1,'CONDUCTOR D')", [dni]);
  const manual = ok(await enviar("/personal/ingresos", {
    fecha:"2026-10-27T07:00",nombre:"CONDUCTOR D",dni,operacion:"Operación",motivo:"Trabajo",agente:"AB",
  }));
  const firmado = ok(await enviar(`/personal/${manual.id}/firma`, { revision: manual.revision, conformidad:true }, { archivos:[["firma",png,"firma.png"]] }));
  const libre = independiente("MAN001");
  libre.identificacion.dni = dni;
  const v = ok(await enviar("/vehiculos/salidas", libre, { archivos: cinco() }));
  assert.equal(v.ingresoRegistrado,false);
  assert.equal(v.salida.estadoPersonal,"REGISTRADA");
  assert.equal(v.salida.personalIngresoId,manual.id);
  const p = (await obtener(`/personal/${manual.id}`)).body.registro;
  assert.equal(p.estado,"Salida registrada");
  assert.equal(p.fecha,manual.fecha);
  assert.equal(p.motivo,manual.motivo);
  assert.deepEqual(p.firmaIngreso,firmado.firmaIngreso);
});

test("salida vehicular advierte cuando no hay ingreso personal válido, sin inventar registros", async () => {
  const dniSin = "90000915", dniOtra = "90000916", dniPosterior = "90000917";
  await pool.query("INSERT INTO public.personal(id,dni,nombre_completo) VALUES (915,$1,'SIN INGRESO'),(916,$2,'OTRA BASE'),(917,$3,'INGRESO POSTERIOR')", [dniSin,dniOtra,dniPosterior]);
  const manual = (dni,fecha) => ({dni,fecha,nombre:"CONDUCTOR",operacion:"Operación",motivo:"Trabajo",agente:"AB"});
  const otra = ok(await enviar("/personal/ingresos", manual(dniOtra,"2026-10-27T07:00"), {ip:ipB}));
  const posterior = ok(await enviar("/personal/ingresos", manual(dniPosterior,"2026-10-27T12:00")));
  const antes = await cuenta("registros");
  for (const [placa,dni,estado] of [
    ["AVI001",dniSin,"SIN_INGRESO"],
    ["AVI002",dniOtra,"OTRA_BASE"],
    ["AVI003",dniPosterior,"FECHA_ANTERIOR"],
  ]) {
    const libre = independiente(placa);
    libre.identificacion.dni = dni;
    const v = ok(await enviar("/vehiculos/salidas", libre, { archivos: cinco() }));
    assert.equal(v.salida.estadoPersonal,estado);
    assert.equal(v.salida.personalIngresoId,undefined);
    assert.equal(v.estado,"Salida registrada");
    assert.equal((await obtener(`/vehiculos/${v.id}`)).body.registro.salida.estadoPersonal,estado);
  }
  assert.equal(await cuenta("registros"),antes);
  assert.equal((await obtener(`/personal/${otra.id}`,ipB)).body.registro.estado,"En instalaciones");
  assert.equal((await obtener(`/personal/${posterior.id}`)).body.registro.estado,"En instalaciones");

  const contradictoria = independiente("AVI004");
  contradictoria.identificacion.dni = dniSin;
  contradictoria.salida = salida({dni:dniPosterior,conductor:"CONDUCTOR"});
  assert.equal((await enviar("/vehiculos/salidas",contradictoria,{archivos:cinco()})).status,422);
});
