import useArchivoApi from "../../../hooks/useArchivoApi.js";
import { VISTA_KILOMETRAJE, VISTAS, VISTAS_ESPEJOS } from "../services/vistasVehiculo.js";

import { fechaLegible } from "../../../utils/fechas.js";

function FotografiaGuardada({ archivo, vista }) {
  const { url: direccion, error, reintentar } = useArchivoApi(archivo);
  return (
    <figure className="foto-detalle">
      {direccion ? (
        <a href={direccion} target="_blank" rel="noopener noreferrer">
          <img src={direccion} alt={vista} />
        </a>
      ) : (
        <div><p>{error || "Cargando fotografía…"}</p>{error && <button type="button" className="boton-secundario" onClick={reintentar}>Reintentar</button>}</div>
      )}
      <figcaption>{vista}</figcaption>
    </figure>
  );
}

export function FirmaRegistrada({ firma }) {
  return (
    <section className="firma-registrada">
      <h3>Ingreso firmado</h3>
      <p>DNI: {firma.dni}</p>
      <p>Fecha de firma: {fechaLegible(firma.fecha)}</p>
      <img src={firma.imagen} alt="Firma de ingreso del conductor" />
    </section>
  );
}

const mensajesSalidaPersonal = {
  REGISTRADA: "La salida del conductor se registró también en Personal.",
  SIN_INGRESO: "No se encontró un ingreso personal abierto para el conductor. Si ya se registró su salida, no es necesario repetirla.",
  OTRA_BASE: "El conductor tiene un ingreso personal abierto en otra base. No se modificó ese registro.",
  FECHA_ANTERIOR: "La hora de salida vehicular es anterior al ingreso personal abierto. Revise los movimientos de Personal.",
  DNI_NO_CONFIRMADO: "La versión anterior del formulario no confirmó el DNI de salida. Revise los movimientos de Personal.",
};

function DetalleVehiculo({ vehiculo, onVolver, soloIngreso = false }) {
  const sinIngreso =
    vehiculo.ingresoRegistrado === false ||
    vehiculo.tipoRegistro === "SALIDA_SIN_INGRESO";
  const datos = sinIngreso
    ? [
        ["Estado del registro", vehiculo.estado],
        ["Base", vehiculo.base],
        ["Placa de la unidad", vehiculo.placa],
        ["Placa de carreta", vehiculo.carreta],
        ["Conductor", vehiculo.conductor],
        ["DNI del conductor", vehiculo.dni],
        ["Operación", vehiculo.operacion],
      ]
    : [
        ["Estado del registro", vehiculo.estado],
        ["Base", vehiculo.base],
        ["Fecha y hora de ingreso", fechaLegible(vehiculo.fecha)],
        ["Agente de entrada", vehiculo.agente],
        ["Placa de la unidad", vehiculo.placa],
        ["Placa de carreta", vehiculo.carreta],
        ["Conductor", vehiculo.conductor],
        ["DNI del conductor", vehiculo.dni],
        ["Kilometraje de entrada", vehiculo.kilometraje],
        ["Origen", vehiculo.origen],
        ["Destino", vehiculo.destino],
        ["Operación", vehiculo.operacion],
        ["Estado de la unidad", vehiculo.condicion],
        ["Neumático de repuesto", vehiculo.repuesto],
        ["Condición de carga", vehiculo.carga],
        ["Precintos y materiales", vehiculo.precintos],
        ["Observaciones", vehiculo.observaciones],
      ];
  const lista = (filas) => (
    <dl className="datos-detalle">
      {filas.map(([etiqueta, valor]) => (
        <div key={etiqueta}>
          <dt>{etiqueta}</dt>
          <dd>{valor == null || valor === "" ? "—" : valor}</dd>
        </div>
      ))}
    </dl>
  );
  const fotos = (archivos) => (
    <div className="cuadricula-fotos">
      {[...VISTAS, VISTA_KILOMETRAJE, ...VISTAS_ESPEJOS].map((vista) =>
        archivos?.[vista] ? (
          <FotografiaGuardada
            key={vista}
            vista={vista}
            archivo={archivos[vista]}
          />
        ) : null,
      )}
    </div>
  );
  return (
    <section>
      {onVolver && (
        <button type="button" className="boton-secundario" onClick={onVolver}>
          Volver
        </button>
      )}
      <h2>{vehiculo.placa}</h2>
      <p>{sinIngreso ? "Detalle de salida" : "Detalle del ingreso"}</p>
      {!soloIngreso && mensajesSalidaPersonal[vehiculo.salida?.estadoPersonal] && (
        <p role="status" className={vehiculo.salida.estadoPersonal === "REGISTRADA" ? "mensaje-exito" : "nota-movimiento"}>
          {vehiculo.salida.estadoPersonal !== "REGISTRADA" && <strong>Salida del vehículo guardada. Atención: </strong>}
          {mensajesSalidaPersonal[vehiculo.salida.estadoPersonal]}
        </p>
      )}
      {sinIngreso && (
        <p className="nota-movimiento">
          Salida registrada sin ingreso previo en la app.
        </p>
      )}
      {lista(datos)}
      {!sinIngreso && (
        <>
          {vehiculo.controles?.length > 0 && (
            <>
              <h3>Controles realizados al ingreso</h3>
              <ul>{vehiculo.controles.map(control => <li key={control}>{control}</li>)}</ul>
            </>
          )}
          {vehiculo.desviacion && <section><h3>Desviación encontrada</h3><p>{vehiculo.desviacion}</p>{vehiculo.descripcionDesviacion && <p>{vehiculo.descripcionDesviacion}</p>}<div className="cuadricula-fotos">{(vehiculo.fotosDesviacion || []).map((archivo, i) => <FotografiaGuardada key={archivo.id} archivo={archivo} vista={`Desviación ${i + 1}`} />)}</div></section>}
          <h3>Fotografías de ingreso</h3>
          {fotos(vehiculo.fotos)}
        </>
      )}
      {!soloIngreso && vehiculo.salida && (
        <>
          <h3>Datos de salida</h3>
          {lista([
            ["Fecha y hora de salida", fechaLegible(vehiculo.salida.fecha)],
            ["Agente de salida", vehiculo.salida.agente],
            ["Kilometraje de salida", vehiculo.salida.kilometraje],
            ...(vehiculo.salida.conductor
              ? [
                  ["Conductor a la salida", vehiculo.salida.conductor],
                  ["DNI a la salida", vehiculo.salida.dni],
                ]
              : []),
            ["Destino", vehiculo.salida.destino],
            ["Boleta / autorización", vehiculo.salida.boleta],
            ...(vehiculo.salida.precintos ? [["Carga, precintos y observaciones (histórico)", vehiculo.salida.precintos]] : []),
            ...(vehiculo.salida.observaciones ? [["Observaciones de salida", vehiculo.salida.observaciones]] : []),
            ...(vehiculo.salida.controles?.length ? [["Controles de salida", vehiculo.salida.controles.join(" · ")]] : []),
          ])}
          {vehiculo.salida.desviacion && <section><h3>Desviación encontrada en la salida</h3><p>{vehiculo.salida.desviacion}</p>{vehiculo.salida.descripcionDesviacion && <p>{vehiculo.salida.descripcionDesviacion}</p>}<div className="cuadricula-fotos">{(vehiculo.salida.fotosDesviacion || []).map((archivo, i) => <FotografiaGuardada key={archivo.id} archivo={archivo} vista={`Desviación de salida ${i + 1}`} />)}</div></section>}
          <h3>Fotografías de salida</h3>
          {fotos(vehiculo.salida.fotos)}
        </>
      )}
    </section>
  );
}

export default DetalleVehiculo;
