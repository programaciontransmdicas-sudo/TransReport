import BuscadorDniConductor from "./BuscadorDniConductor.jsx";
import { useConductorDni } from "./useConductorDni.js";
import "./ingreso-fotos.css";
import { SeleccionarAdjuntos } from "../../../components/comunes/ElementosControl.jsx";
import { useCatalogos } from "../../configuracion/catalogo.js";
import { useOperacionVehiculo } from "../../../components/catalogos/useOperacionVehiculo.js";
import Selector from "../../../components/comunes/Selector.jsx";
import { nuevoId } from "../../../utils/identificador.js";
import { useRef, useState } from "react";
import FotosVehiculo, { VISTAS } from "./FotosVehiculo.jsx";
import { MAX_FOTOS_ESPEJOS, MIN_FOTOS_ESPEJOS } from "../services/vistasVehiculo.js";
import { BuscadorCatalogo } from "../../../components/catalogos/BuscadorCatalogo.jsx";

import { leerConfiguracion } from "../../../services/api/configuracion.js";
const campos = [
  {
    nombre: "base",
    etiqueta: "Base",
    opciones: ["Peruarbo", "Moquegua", "Espinar"],
    obligatorio: true,
  },
  {
    nombre: "fecha",
    etiqueta: "Fecha y hora de ingreso",
    tipo: "datetime-local",
    obligatorio: true,
  },
  {
    nombre: "agente",
    etiqueta: "Agente de entrada",
    obligatorio: true,
  },
  {
    nombre: "placa",
    etiqueta: "Placa de tracto / unidad",
    obligatorio: true,
  },
  {
    nombre: "carreta",
    etiqueta: "Placa de carreta",
  },
   {
    nombre: "operacion",
    etiqueta: "Cliente / Operación",
    obligatorio: true,
  },
   {
    nombre: "dni",
    etiqueta: "DNI del conductor",
    obligatorio: true,
    patron: "[0-9]{8}",
    longitud: 8,
  },
  {
    nombre: "conductor",
    etiqueta: "Apellidos y nombres del conductor",
    obligatorio: true,
  },
 
  {
    nombre: "kilometraje",
    etiqueta: "Kilometraje de entrada",
    patron: "[0-9]{1,8}",
    longitud: 8,
    obligatorio: true,
  },
  {
    nombre: "origen",
    etiqueta: "Origen",
    opciones: ["Ejemplo: base", "Ejemplo: taller", "Ejemplo: cliente"],
    obligatorio: true,
  },
  {
    nombre: "destino",
    etiqueta: "Destino",
    opciones: ["Ejemplo: base", "Ejemplo: taller", "Ejemplo: cliente"],
  },
 
  {
    nombre: "repuesto",
    etiqueta: "Neumático de repuesto",
    opciones: ["Presente", "Ausente", "Con observación"],
    obligatorio: true,
  },
  {
    nombre: "carga",
    etiqueta: "Condición de carga",
    opciones: ["Sin carga", "Cargada"],
    obligatorio: true,
  },
];

import { fechaLocal } from "../../../utils/registros.js";

function formatearPlaca(valor) {
  const placa = valor.trim().toUpperCase().replace(/-/g, "");

  return placa ? `${placa.slice(0, 3)}-${placa.slice(3)}` : "";
}

function IngresoVehiculo({ onGuardar, onVolver }) {
  const catalogos = useCatalogos();
  const id = useRef(nuevoId());
  const formulario = useRef(null);
  const agenteSeleccionado = useRef(null);
  const conductor = useConductorDni();
  const vinculoOperacion = useOperacionVehiculo(formulario);
  const [fotos, setFotos] = useState({});
  const [fotosEspejos, setFotosEspejos] = useState([]);
  const [desviacion, setDesviacion] = useState("");
  const [fotosDesviacion, setFotosDesviacion] = useState([]);
  const [error, setError] = useState("");

  function cambiarFoto(vista, archivo) {
    setFotos((anteriores) => ({
      ...anteriores,
      [vista]: archivo,
    }));

    setError("");
  }

  function guardar(evento) {
    evento.preventDefault();

    const formulario = new FormData(evento.currentTarget);
    const datos = {};

    for (const campo of campos) {
      datos[campo.nombre] = String(formulario.get(campo.nombre) || "").trim();

      if (campo.obligatorio && !datos[campo.nombre] && !['conductor', 'dni'].includes(campo.nombre)) {
        setError(`Complete: ${campo.etiqueta}.`);
        return;
      }
    }

    if (!conductor.verificado || datos.dni !== conductor.dni || datos.conductor !== conductor.nombre) {
      setError("Ingrese un DNI de conductor válido y espere a que aparezca su nombre.");
      return;
    }
    if (!agenteSeleccionado.current || datos.agente !== agenteSeleccionado.current.nombre_completo) {
      setError("Seleccione un agente de Seguridad Patrimonial de la lista.");
      return;
    }

    const faltantes = VISTAS.filter((vista) => !fotos[vista]);

    if (faltantes.length > 0) {
      setError(`Faltan fotografías: ${faltantes.join(", ")}.`);
      return;
    }

    if (fotosEspejos.length < MIN_FOTOS_ESPEJOS || fotosEspejos.length > MAX_FOTOS_ESPEJOS) {
      setError(`Adjunte entre ${MIN_FOTOS_ESPEJOS} y ${MAX_FOTOS_ESPEJOS} fotografías del estado de los espejos.`);
      return;
    }

    if (!desviacion) {
      setError("Indique si encontró una desviación.");
      return;
    }
    const descripcionDesviacion = desviacion === "Sí" ? String(formulario.get("descripcionDesviacion") || "").trim() : "";
    if (desviacion === "Sí" && !descripcionDesviacion) {
      setError("Describa la desviación encontrada.");
      return;
    }
    onGuardar({
      ...datos,
      ...(formulario.get("clienteOperacionId") ? { clienteOperacionId: Number(formulario.get("clienteOperacionId")) } : {}),
      id: id.current,
      placa: formatearPlaca(datos.placa),
      carreta: formatearPlaca(datos.carreta),
      kilometraje: Number(datos.kilometraje),
      controles: formulario.getAll("controles"),
      observaciones: String(formulario.get("observaciones") || "").trim(),
      estado: "En base",
      desviacion,
      descripcionDesviacion,
      fotosDesviacion: desviacion === "Sí" ? fotosDesviacion : [],
      incluyeEspejos: true,
      fotosEspejos,
      fotos,
    });
  }

  if (catalogos.cargando) return <p>Cargando listas…</p>;
  if (catalogos.error) return <p className="mensaje-error" role="alert">{catalogos.error} <button type="button" onClick={catalogos.cargar}>Reintentar</button> <button type="button" onClick={onVolver}>Volver</button></p>;
  return (
    <section>
      <button type="button" className="boton-secundario" onClick={onVolver}>
        Volver
      </button>

      <h2>Ingreso de vehículo</h2>
      <p className="nota-formulario">Los campos con * son obligatorios.</p>

      <form ref={formulario} className="formulario" onSubmit={guardar}>
        <input type="hidden" name="clienteOperacionId" />
        {[
          {
            titulo: "Unidad y conductor",
            nombres: [
              "base",
              "placa",
              "carreta",
              "conductor",
              "dni",
              "operacion",
            ],
          },
          {
            titulo: "Datos del ingreso",
            nombres: campos
              .map((c) => c.nombre)
              .filter(
                (n) =>
                  ![
                    "base",
                    "placa",
                    "carreta",
                    "conductor",
                    "dni",
                    "operacion",
                  ].includes(n),
              ),
          },
        ].map((seccion, i) => (
          <section className="seccion-formulario" key={seccion.titulo}>
            <div className="cabecera-seccion">
              <span className="numero-seccion">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3>{seccion.titulo}</h3>
            </div>
            <div className="grilla-campos-formulario">
              {campos
                .filter((c) => seccion.nombres.includes(c.nombre))
                .map((campo) => {
                  const esPlaca = ["placa", "carreta"].includes(campo.nombre);

                  return (
                    <div className="campo" key={campo.nombre}>
                      <label id={`etiqueta-${campo.nombre}`} htmlFor={campo.nombre}>
                        {campo.etiqueta}
                        {campo.obligatorio ? " *" : ""}
                      </label>

                      {campo.opciones ? (
                        <Selector
                          id={campo.nombre}
                          name={campo.nombre}
                          required={campo.obligatorio}
                          defaultValue={
                            campo.nombre === "base"
                              ? leerConfiguracion()?.dispositivo.base
                              : ""
                          }
                        >
                          <option value="">Seleccione…</option>

                          {(campo.nombre === "base"
                            ? [leerConfiguracion()?.dispositivo.base]
                            : catalogos.opciones("vehiculos", campo.nombre)
                          ).map((opcion) => (
                            <option key={opcion} value={opcion}>
                              {opcion}
                            </option>
                          ))}
                        </Selector>
                      ) : campo.nombre === 'agente' ? (
                        <BuscadorCatalogo tipo="agentes" id={campo.nombre} name={campo.nombre} required
                          onSeleccionar={persona => { agenteSeleccionado.current = persona; setError(''); }}
                          onEditar={() => { agenteSeleccionado.current = null; }} />
                      ) : campo.nombre === 'operacion' ? (
                        <BuscadorCatalogo tipo="operaciones" id={campo.nombre} name={campo.nombre} required
                          onSeleccionar={vinculoOperacion.elegirOperacion} onEditar={vinculoOperacion.editarOperacion} />
                      ) : campo.nombre === 'dni' ? (
                        <BuscadorDniConductor conductor={conductor} id="dni" />
                      ) : campo.nombre === 'conductor' ? (
                        <input id="conductor" name="conductor" value={conductor.nombre} readOnly aria-readonly="true" placeholder="Se completa con el DNI" />
                      ) : ['placa', 'carreta'].includes(campo.nombre) ? (
                        <BuscadorCatalogo
                          tipo={esPlaca ? 'vehiculos' : 'personal'}
                          id={campo.nombre}
                          name={campo.nombre}
                          required={campo.obligatorio}
                          pattern={esPlaca ? "[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}" : campo.patron}
                          maxLength={esPlaca ? 7 : campo.longitud || 255}
                          inputMode={campo.nombre === 'dni' ? 'numeric' : undefined}
                          onSeleccionar={campo.nombre === 'placa' ? vinculoOperacion.elegirPlaca : undefined}
                          onEditar={campo.nombre === 'placa' ? vinculoOperacion.editarPlaca : undefined}
                        />
                      ) : (
                        <input
                          id={campo.nombre}
                          name={campo.nombre}
                          type={campo.tipo || "text"}
                          required={campo.obligatorio}
                          defaultValue={
                            campo.nombre === "fecha" ? fechaLocal() : ""
                          }
                          min={campo.tipo === "number" ? 0 : undefined}
                          step={campo.tipo === "number" ? 1 : undefined}
                          pattern={
                            esPlaca
                              ? "[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}"
                              : campo.patron
                          }
                          maxLength={esPlaca ? 7 : campo.longitud}
                          inputMode={
                            ["dni", "kilometraje"].includes(campo.nombre) ? "numeric" : undefined
                          }
                        />
                      )}
                    </div>
                  );
                })}
            </div>
          </section>
        ))}

        <FotosVehiculo fotos={fotos} onCambiar={cambiarFoto} />
        <section className="seccion-formulario espejos-ingreso">
          <div className="cabecera-seccion"><h3>Estado de los espejos</h3></div>
          <div className="ingreso-evidencias-contenido">
            <p className="ingreso-evidencias-ayuda">Adjunta entre {MIN_FOTOS_ESPEJOS} y {MAX_FOTOS_ESPEJOS} fotografías para mostrar el estado de los espejos.</p>
            <SeleccionarAdjuntos titulo="Elegir fotos" archivos={fotosEspejos} onCambiar={setFotosEspejos} obligatorio maximo={MAX_FOTOS_ESPEJOS} />
            <p className="ingreso-evidencias-contador" role="status">{fotosEspejos.length} de {MAX_FOTOS_ESPEJOS} fotografías añadidas</p>
          </div>
        </section>
        

        <div className="campo">
          <label id="etiqueta-observaciones" htmlFor="observaciones">Observaciones</label>
          <textarea id="observaciones" name="observaciones" rows={3} />
        </div>

        <section className="seccion-formulario ingreso-desviacion">
          <div className="cabecera-seccion"><h3>Desviaciones</h3></div>
          <div className="ingreso-evidencias-contenido">
          <div className="campo">
            <label id="etiqueta-desviacion" htmlFor="desviacion">¿Se encontró una desviación? *</label>
            <Selector id="desviacion" value={desviacion} onChange={(e) => { setDesviacion(e.target.value); setError(""); }} aria-label="¿Se encontró una desviación?" required>
              <option value="">Seleccione...</option><option value="Sí">Sí</option><option value="No">No</option>
            </Selector>
          </div>
          {desviacion === "Sí" && <>
            <div className="campo"><label htmlFor="descripcionDesviacion">Descripción de la desviación *</label><textarea id="descripcionDesviacion" name="descripcionDesviacion" rows={3} maxLength={10000} required /></div>
            <SeleccionarAdjuntos titulo="Fotos de la desviación" archivos={fotosDesviacion} onCambiar={setFotosDesviacion} maximo={10} />
          </>}
          </div>
        </section>

        {error && (
          <p className="mensaje-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="boton-principal">
          Guardar ingreso
        </button>
      </form>
    </section>
  );
}

export default IngresoVehiculo;
