import { buscarIngresoAbierto, obtenerPersonal, guardarPersonal } from "../personal/repository.js";
import { obtenerPersonalActivoUnico } from "../catalogos/validarPersonal.js";
import {
  buscarVehiculosMaestro,
  buscarOperacionActiva,
  insertarMovimiento,
  insertarFotoVehiculo,
  buscarIngresosAbiertos,
  buscarSalidaExistente,
  actualizarDatosVehiculo,
  obtenerVehiculo,
  guardarVehiculo,
  hidratarVehiculo,
} from "./repository.js";
import { randomUUID } from "node:crypto";
import { VISTAS, VISTAS_ESPEJOS, VISTA_KILOMETRAJE, CHECKS } from "./schemas.js";
import { instante } from "../../utils/validaciones.js";
import {
  exigir,
  baseAutorizada,
  fechaPosterior,
  revisionValida,
} from "../../utils/reglas.js";
import { bloquear } from "../../services/operacionesService.js";
import {
  guardarArchivos,
  seleccionarArchivos,
  exigirCamposArchivos,
} from "../archivos/service.js";
const mostrar = (v) => (v ? `${v.slice(0, 3)}-${v.slice(3)}` : "");
const camposOpcionales = new Set([...Object.keys(VISTA_KILOMETRAJE), "espejo3", "espejo4"]);

function seleccionarFotosMovimiento(archivos, incluyeEspejos, { espejosOpcionales = false } = {}) {
  // Los envíos de versiones anteriores pueden no incluir el indicador de espejos.
  const vistas = { ...VISTAS, ...VISTA_KILOMETRAJE, ...(incluyeEspejos ? VISTAS_ESPEJOS : {}) };
  exigirCamposArchivos(archivos, [...Object.keys(vistas), "evidencias"]);
  return Object.entries(vistas).flatMap(([campo, vista]) =>
    seleccionarArchivos(archivos, campo, { min: camposOpcionales.has(campo) || (espejosOpcionales && Object.hasOwn(VISTAS_ESPEJOS, campo)) ? 0 : 1, max: 1 })
      .map((archivo) => ({ vista, archivo })),
  );
}

export function crearVehiculosService({ almacen }) {
  async function maestros(c, d) {
    const filas = await buscarVehiculosMaestro(c, d.placa);
    exigir(
      filas.length <= 1,
      "Hay placas equivalentes en el catálogo del ERP.",
      409,
    );
    if (d.clienteOperacionId) {
      const op = await buscarOperacionActiva(c, d.clienteOperacionId);
      exigir(op, "La operación seleccionada no está activa en el ERP.");
    }
    return { vehiculoPlaca: filas[0]?.placa || null };
  }
  async function movimiento(c, datos, tipo, fotosMovimiento, intentadas) {
    const evento = tipo === "INGRESO" ? datos : datos.salida;
    const id = randomUUID(),
      fotos = {};
    await insertarMovimiento(c, [
      id,
      datos.id,
      tipo,
      new Date(instante(evento.fecha)).toISOString(),
      evento.agente,
      evento.kilometraje,
      evento.conductor || datos.conductor,
      evento.dni || datos.dni,
      evento.origen || null,
      evento.destino || null,
      evento.condicion || null,
      evento.repuesto || null,
      evento.carga || null,
      evento.controles.includes(CHECKS[0]),
      evento.controles.includes(CHECKS[1]),
      evento.boleta || "",
      evento.precintos || "",
      evento.observaciones || "",
    ]);
    const guardadas = await guardarArchivos({
      cliente: c, almacen, tipo: "vehiculos", registroId: datos.id, base: datos.base,
      fotos: fotosMovimiento.map(({ archivo }) => archivo), intentadas,
    });
    for (const [i, { vista, archivo }] of fotosMovimiento.entries()) {
      const { referencia, publicId } = guardadas[i];
      await insertarFotoVehiculo(c, [referencia.id, id, vista, publicId, archivo.formato, archivo.bytes]);
      fotos[vista] = referencia;
    }
    return fotos;
  }
  async function cerrarConductor(c, datos, dniSalidaConfirmado) {
    const salida = datos.salida;
    // Una versión anterior puede enviar una salida vinculada sin DNI de salida.
    // No presumir que quien condujo al ingresar es quien está saliendo.
    if (!dniSalidaConfirmado) return { estadoPersonal: "DNI_NO_CONFIRMADO" };

    await bloquear(c, `personal:${salida.dni}`);
    const [abierto] = await buscarIngresoAbierto(c, salida.dni, { bloquear: true });
    if (!abierto) return { estadoPersonal: "SIN_INGRESO" };
    if (abierto.base !== datos.base) return { estadoPersonal: "OTRA_BASE" };

    const { datos: persona } = await obtenerPersonal(c, abierto.id, datos.base, { bloquear: true });
    // Una salida registrada tarde no debe cerrar un ingreso posterior.
    if (!(instante(salida.fecha) >= instante(persona.fecha)))
      return { estadoPersonal: "FECHA_ANTERIOR" };

    await guardarPersonal(c, {
      ...persona,
      salida: salida.fecha,
      salidaRegistradaEn: new Date().toISOString(),
      estado: "Salida registrada",
      vehiculoSalidaId: datos.id,
      placaSalida: datos.placa,
      agenteSalida: salida.agente,
    });
    return { estadoPersonal: "REGISTRADA", personalIngresoId: persona.id };
  }
  return {
    async ingreso(c, d, files, dispositivo, intentadas) {
      const base = baseAutorizada(d.base, dispositivo);
      const { incluyeEspejos, ...informacion } = d;
      const fotosMovimiento = seleccionarFotosMovimiento(files, incluyeEspejos, { espejosOpcionales: true });
      const evidencias = seleccionarArchivos(files, "evidencias", { max: 10 });
      exigir(d.desviacion === "Sí" || (!d.descripcionDesviacion && !evidencias.length), "Las evidencias requieren indicar que existe una desviación.");
      exigir(d.desviacion !== "Sí" || d.descripcionDesviacion, "Describa la desviación encontrada.");
      await bloquear(c, `placa:${d.placa}`);
      exigir(
        !(await buscarIngresosAbiertos(c, d.placa)).length,
        "Esta unidad ya tiene un ingreso abierto.",
        409,
      );
      const conductor = await obtenerPersonalActivoUnico(c, d.dni);
      const datos = {
        ...informacion,
        conductor: conductor.nombre_completo.trim(),
        ...(await maestros(c, d)),
        id: d.id || randomUUID(),
        base,
        placa: mostrar(d.placa),
        carreta: mostrar(d.carreta),
        estado: "En base",
        ingresoRegistrado: true,
        origenRegistro: "DISPOSITIVO_COMPARTIDO",
        fotos: {},
      };
      // Comparte el bloqueo por DNI con los ingresos manuales y grupales.
      await bloquear(c, `personal:${datos.dni}`);
      const [abierto] = await buscarIngresoAbierto(c, datos.dni, { bloquear: true });
      exigir(!abierto || abierto.base === base,
        "El conductor ya tiene un ingreso abierto en otra base. Registre su salida antes de continuar.", 409);
      datos.personalIngresoId = abierto?.id || randomUUID();
      const row = await guardarVehiculo(c, datos, { nuevo: true });
      // Ambos ingresos se guardan en la misma transacción de la operación.
      if (!abierto) {
        await guardarPersonal(c, {
          id: datos.personalIngresoId,
          base,
          fecha: datos.fecha,
          nombre: datos.conductor,
          dni: datos.dni,
          personalId: conductor.id,
          motivo: "Ingreso de vehículo",
          agente: datos.agente,
          operacion: datos.operacion,
          placa: datos.placa,
          registradoEn: new Date().toISOString(),
          estado: "En instalaciones",
          vehiculoIngresoId: datos.id,
        }, { nuevo: true });
      }
      datos.fotos = await movimiento(c, datos, "INGRESO", fotosMovimiento, intentadas);
      if (d.desviacion === "Sí") {
        const guardadas = await guardarArchivos({ cliente: c, almacen, tipo: "vehiculos", registroId: datos.id, base, fotos: evidencias, intentadas });
        datos.fotosDesviacion = guardadas.map(({ referencia }) => referencia);
      }
      await actualizarDatosVehiculo(c, datos.id, datos);
      return { ...row, datos };
    },
    async salida(c, d, files, dispositivo, intentadas, clave) {
      const { incluyeEspejos, ...salida } = d.salida;
      const fotosMovimiento = seleccionarFotosMovimiento(files, incluyeEspejos);
      const evidencias = seleccionarArchivos(files, "evidencias", { max: 10 });
      exigir(d.salida.desviacion === "Sí" || (!d.salida.descripcionDesviacion && !evidencias.length), "Las evidencias requieren indicar que existe una desviación.");
      exigir(d.salida.desviacion !== "Sí" || d.salida.descripcionDesviacion, "Describa la desviación encontrada.");
      let row, placa;
      if (d.idIngreso) {
        row = await obtenerVehiculo(c, d.idIngreso, dispositivo.base);
        placa = row.placa;
      } else {
        baseAutorizada(d.identificacion.base, dispositivo);
        placa = d.identificacion.placa;
      }
      await bloquear(c, `placa:${placa}`);
      if (d.idNuevo)
        exigir(
          !(await buscarSalidaExistente(c, d.idNuevo)).length,
          "Este movimiento de salida ya está registrado.",
          409,
        );
      if (d.idIngreso) {
        row = await obtenerVehiculo(c, d.idIngreso, dispositivo.base, {
          bloquear: true,
        });
        revisionValida(row, d.revision);
        exigir(row.estado === "En base", "La salida ya fue registrada.", 409);
      } else {
        row = (await buscarIngresosAbiertos(c, placa, true))[0];
        if (row) {
          exigir(
            row.base === dispositivo.base,
            "La unidad tiene un ingreso abierto en otra base.",
            409,
          );
          row = await hidratarVehiculo(c, row);
        }
      }
      if (row) {
        fechaPosterior(d.salida.fecha, row.datos.fecha);
        exigir(
          d.salida.kilometraje >= row.datos.kilometraje,
          "El kilometraje de salida no puede ser menor al ingreso.",
        );
      }
      // En una salida libre ambas identificaciones deben corresponder al mismo conductor.
      exigir(d.idIngreso || !d.salida.dni || d.salida.dni === d.identificacion.dni,
        "El DNI del conductor de salida no coincide con la identificación de la unidad.");
      const dniSalidaConfirmado = d.idIngreso ? d.salida.dni : d.identificacion.dni;
      const dniSalida = dniSalidaConfirmado || row.datos.dni;
      const conductorSalida = await obtenerPersonalActivoUnico(c, dniSalida);
      const independiente = !row;
      const datos = row
        ? { ...row.datos }
        : {
            ...d.identificacion,
            conductor: conductorSalida.nombre_completo.trim(),
            ...(await maestros(c, d.identificacion)),
            id: d.idNuevo,
            base: dispositivo.base,
            placa: mostrar(placa),
            carreta: mostrar(d.identificacion.carreta),
            fecha: d.salida.fecha,
            tipoRegistro: "SALIDA_SIN_INGRESO",
            ingresoRegistrado: false,
            origenRegistro: "DISPOSITIVO_COMPARTIDO",
          };
      datos.estado = "Salida registrada";
      datos.salida = {
        ...salida,
        conductor: conductorSalida.nombre_completo.trim(),
        dni: dniSalida,
        idMovimiento: d.idNuevo || clave,
        origenRegistro: "DISPOSITIVO_COMPARTIDO",
        fotos: {},
      };
      if (independiente) row = await guardarVehiculo(c, datos, { nuevo: true });
      // El cierre de Personal forma parte de la misma transacción que las fotos y la salida vehicular.
      Object.assign(datos.salida, await cerrarConductor(c, datos, dniSalidaConfirmado));
      datos.salida.fotos = await movimiento(
        c,
        datos,
        "SALIDA",
        fotosMovimiento,
        intentadas,
      );
      if (d.salida.desviacion === "Sí") {
        const guardadas = await guardarArchivos({ cliente: c, almacen, tipo: "vehiculos", registroId: datos.id, base: datos.base, fotos: evidencias, intentadas });
        datos.salida.fotosDesviacion = guardadas.map(({ referencia }) => referencia);
      }
      if (independiente) {
        await actualizarDatosVehiculo(c, datos.id, datos);
        return { ...row, datos };
      }
      return guardarVehiculo(c, datos);
    },
  };
}
