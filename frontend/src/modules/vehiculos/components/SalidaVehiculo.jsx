import BuscadorDniConductor from "./BuscadorDniConductor.jsx";
import { useConductorDni } from "./useConductorDni.js";
import "./ingreso-fotos.css";
import { SeleccionarAdjuntos } from "../../../components/comunes/ElementosControl.jsx";
import { useCatalogos } from "../../configuracion/catalogo.js";
import { useOperacionVehiculo } from "../../../components/catalogos/useOperacionVehiculo.js";
import Selector from "../../../components/comunes/Selector.jsx";
import { nuevoId } from "../../../utils/identificador.js";
import { useState, useRef } from "react";
import { BuscadorCatalogo } from "../../../components/catalogos/BuscadorCatalogo.jsx";
import FotosVehiculo, { VISTAS } from "./FotosVehiculo.jsx";
import { MAX_FOTOS_ESPEJOS, MIN_FOTOS_ESPEJOS } from "../services/vistasVehiculo.js";
import { leerConfiguracion } from "../../../services/api/configuracion.js";
import { mostrarPlaca } from "../services/movimientosVehiculos.js";
import { fechaLocal, fechaParaCampo } from "../../../utils/registros.js";
function CamposConductorSalida({ conductor }) {
  return <>
    <div className="campo">
      <label htmlFor="dni-salida">DNI del conductor que sale *</label>
      <BuscadorDniConductor conductor={conductor} id="dni-salida" />
      <small>Verifique el DNI de quien realmente se retira. Si tiene un ingreso personal abierto en esta base, se registrará su salida al guardar.</small>
    </div>
    <div className="campo">
      <label htmlFor="conductor-salida">Apellidos y nombres del conductor *</label>
      <input id="conductor-salida" name="conductor" value={conductor.nombre} readOnly aria-readonly="true" placeholder="Se completa con el DNI" />
    </div>
  </>;
}
export default function SalidaVehiculo({ vehiculo, onGuardar, onVolver }) {
  const catalogos = useCatalogos();
  const [fotos, setFotos] = useState({}),
    [error, setError] = useState("");
  const [fotosEspejos, setFotosEspejos] = useState([]);
  const [desviacion, setDesviacion] = useState("");
  const [fotosDesviacion, setFotosDesviacion] = useState([]);
  const agenteSeleccionado = useRef(null);
  const idNuevo = useRef(nuevoId());
  const formulario = useRef(null);
  const conductor = useConductorDni(vehiculo?.dni);
  const vinculoOperacion = useOperacionVehiculo(formulario);
  const independiente = !vehiculo;
  function cambiarFoto(vista, archivo) {
    setFotos((prev) => ({ ...prev, [vista]: archivo }));
    setError("");
  }
  function guardar(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      fecha = String(f.get("fecha") || ""),
      kilometraje = Number(f.get("kilometraje")),
      agente = String(f.get("agente") || "").trim(),
      destino = String(f.get("destino") || "").trim();
    if (!agente || !destino) {
      setError("Complete el agente y el destino de salida.");
      return;
    }
    if (!conductor.verificado) {
      setError("Ingrese un DNI de conductor válido y espere a que aparezca su nombre.");
      return;
    }
    if (!agenteSeleccionado.current || agente !== agenteSeleccionado.current.nombre_completo) {
      setError("Seleccione un agente de Seguridad Patrimonial de la lista.");
      return;
    }
    if (
      vehiculo &&
      (fecha < fechaParaCampo(vehiculo.fecha) ||
        kilometraje < Number(vehiculo.kilometraje))
    ) {
      setError("Revise la fecha y el kilometraje de salida.");
      return;
    }
    const faltantes = VISTAS.filter((v) => !fotos[v]);
    if (faltantes.length) {
      setError("Faltan fotografías: " + faltantes.join(", ") + ".");
      return;
    }
    if (fotosEspejos.length < MIN_FOTOS_ESPEJOS || fotosEspejos.length > MAX_FOTOS_ESPEJOS) {
      setError(`Adjunte entre ${MIN_FOTOS_ESPEJOS} y ${MAX_FOTOS_ESPEJOS} fotografías del estado de los espejos.`);
      return;
    }
    if (!desviacion) { setError("Indique si encontró una desviación."); return; }
    const descripcionDesviacion = desviacion === "Sí" ? String(f.get("descripcionDesviacion") || "").trim() : "";
    if (desviacion === "Sí" && !descripcionDesviacion) { setError("Describa la desviación encontrada."); return; }
    const salida = {
      fecha,
      agente,
      conductor: conductor.nombre,
      dni: conductor.dni,
      kilometraje,
      destino,
      boleta: String(f.get("boleta") || "").trim(),
      observaciones: String(f.get("observaciones") || "").trim(),
      controles: [],
      incluyeEspejos: true,
      desviacion,
      descripcionDesviacion,
      fotosDesviacion: desviacion === "Sí" ? fotosDesviacion : [],
      fotosEspejos,
      fotos,
    };
    if (!independiente) {
      onGuardar(salida);
      return;
    }
    const identificacion = Object.fromEntries(
      ["base", "placa", "carreta", "conductor", "dni", "operacion"].map((k) => [
        k,
        String(f.get(k) || "").trim(),
      ]),
    );
    if (
      !identificacion.base ||
      !identificacion.conductor ||
      !identificacion.operacion
    ) {
      setError("Complete los datos de identificación de la unidad.");
      return;
    }
    if (f.get("clienteOperacionId")) identificacion.clienteOperacionId = Number(f.get("clienteOperacionId"));
    identificacion.placa = mostrarPlaca(identificacion.placa);
    identificacion.carreta = mostrarPlaca(identificacion.carreta);
    onGuardar({ identificacion, salida, idNuevo: idNuevo.current });
  }
  if (catalogos.cargando) return <p>Cargando listas…</p>;
  if (catalogos.error) return <p className="mensaje-error" role="alert">{catalogos.error} <button type="button" onClick={catalogos.cargar}>Reintentar</button> <button type="button" onClick={onVolver}>Volver</button></p>;
  return (
    <section className="salida-vehiculo">
      <button type="button" className="boton-secundario" onClick={onVolver}>
        Volver
      </button>
      <h2>
        {independiente ? "Salida de vehiculos" : `Salida de ${vehiculo.placa}`}
      </h2>
      {independiente ? (
        <p className="nota-movimiento">
          Para unidades que ya se encontraban dentro al iniciar el uso de la
          app. Si hay un ingreso abierto de esa placa en la misma base, la
          salida se vinculará a ese registro.
        </p>
      ) : (
        <p>Conductor de ingreso: {vehiculo.conductor}</p>
      )}
      <form ref={formulario} className="formulario formulario-vehiculo" onSubmit={guardar}>
        <input type="hidden" name="clienteOperacionId" />
        {independiente && (
          <section className="seccion-formulario">
            <div className="cabecera-seccion">
              <span className="numero-seccion">01</span>
              <h3>Unidad y conductor</h3>
            </div>
            <div className="grilla-campos-formulario">
              <div className="campo">
                <label id="etiqueta-base-salida" htmlFor="base-salida">Base *</label>
                <Selector
                  id="base-salida"
                  name="base"
                  required
                  defaultValue={leerConfiguracion()?.dispositivo.base}
                >
                  <option value="">Seleccione…</option>
                  {[leerConfiguracion()?.dispositivo.base].map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </Selector>
              </div>
              <div className="campo">
                <label htmlFor="placa-salida">Placa de tracto / unidad *</label>
                <BuscadorCatalogo tipo="vehiculos" id="placa-salida" name="placa" required
                  onSeleccionar={vinculoOperacion.elegirPlaca} onEditar={vinculoOperacion.editarPlaca}
                  pattern="[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}" maxLength={7} />
              </div>
              <div className="campo">
                <label htmlFor="carreta-salida">Placa de carreta</label>
                <BuscadorCatalogo tipo="vehiculos" id="carreta-salida" name="carreta"
                  pattern="[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}" maxLength={7} />
              </div>
              <div className="campo">
                <label htmlFor="operacion-salida">Cliente / Operación *</label>
                <BuscadorCatalogo tipo="operaciones" id="operacion-salida" name="operacion" required
                  onSeleccionar={vinculoOperacion.elegirOperacion} onEditar={vinculoOperacion.editarOperacion} />
              </div>
              <CamposConductorSalida conductor={conductor} />
            </div>
          </section>
        )}
        <section className="seccion-formulario">
          <div className="cabecera-seccion">
            <span className="numero-seccion">
              {independiente ? "02" : "01"}
            </span>
            <h3>Datos de salida</h3>
          </div>
          <div className="grilla-campos-formulario">
            <div className="campo">
              <label htmlFor="fecha-salida">Fecha y hora de salida *</label>
              <input
                id="fecha-salida"
                name="fecha"
                type="datetime-local"
                defaultValue={fechaLocal()}
                min={fechaParaCampo(vehiculo?.fecha)}
                required
              />
            </div>
            <div className="campo">
              <label htmlFor="agente-salida">
                Agente de salida *
              </label>
              <BuscadorCatalogo tipo="agentes" id="agente-salida" name="agente" required
                onSeleccionar={persona => { agenteSeleccionado.current = persona; setError(""); }}
                onEditar={() => { agenteSeleccionado.current = null; }} />
            </div>
            {!independiente && <CamposConductorSalida conductor={conductor} />}
            <div className="campo">
              <label htmlFor="km-salida">Kilometraje de salida *</label>
              <input
                id="km-salida"
                name="kilometraje"
                type="number"
                min={vehiculo?.kilometraje ?? 0}
                step="1"
                required
              />
            </div>
            <div className="campo">
              <label htmlFor="destino-salida">Destino *</label>
              <Selector id="destino-salida" name="destino" required><option value="">Seleccione…</option>{catalogos.opciones("vehiculos", "destino").map(o => <option key={o} value={o}>{o}</option>)}</Selector>
            </div>
            <div className="campo">
              <label htmlFor="boleta">
                Boleta de salida / autorización, cuando corresponda
              </label>
              <input id="boleta" name="boleta" />
            </div>
          </div>
        </section>
        <FotosVehiculo
          fotos={fotos}
          onCambiar={cambiarFoto}
          titulo="Fotografías de salida"
        />
        <section className="seccion-formulario espejos-ingreso">
          <div className="cabecera-seccion"><h3>Estado de los espejos</h3></div>
          <div className="ingreso-evidencias-contenido">
            <p className="ingreso-evidencias-ayuda">Adjunta entre {MIN_FOTOS_ESPEJOS} y {MAX_FOTOS_ESPEJOS} fotografías para mostrar el estado de los espejos.</p>
            <SeleccionarAdjuntos titulo="Elegir fotos" archivos={fotosEspejos} onCambiar={setFotosEspejos} obligatorio maximo={MAX_FOTOS_ESPEJOS} />
            <p className="ingreso-evidencias-contador" role="status">{fotosEspejos.length} de {MAX_FOTOS_ESPEJOS} fotografías añadidas</p>
          </div>
        </section>
        <div className="campo campo-amplio">
          <label htmlFor="observaciones-salida">Observaciones de salida</label>
          <textarea id="observaciones-salida" name="observaciones" rows={3} />
        </div>
        <section className="seccion-formulario ingreso-desviacion">
          <div className="cabecera-seccion"><h3>Desviaciones</h3></div>
          <div className="ingreso-evidencias-contenido">
            <div className="campo">
              <label id="etiqueta-desviacion-salida" htmlFor="desviacion-salida">¿Se encontró una desviación? *</label>
              <Selector id="desviacion-salida" value={desviacion} onChange={e => { setDesviacion(e.target.value); setError(""); }} required>
                <option value="">Seleccione...</option><option value="Sí">Sí</option><option value="No">No</option>
              </Selector>
            </div>
            {desviacion === "Sí" && <>
              <div className="campo"><label htmlFor="descripcionDesviacion-salida">Descripción de la desviación *</label><textarea id="descripcionDesviacion-salida" name="descripcionDesviacion" rows={3} maxLength={10000} required /></div>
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
          Guardar salida
        </button>
      </form>
    </section>
  );
}
