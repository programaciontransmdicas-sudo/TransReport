import { prepararFotoSeleccionada } from "../../services/api/comprimirImagen.js";
import Selector from "./Selector.jsx";
import { useEffect, useRef, useState } from "react";
import { BuscadorCatalogo, useVinculoPersona } from "../catalogos/BuscadorCatalogo.jsx";
import { fechaLegible } from "../../utils/fechas.js";
import { fechaLocal, fechaParaCampo } from "../../utils/registros.js";

import useArchivoApi from "../../hooks/useArchivoApi.js";
import { seccionesFormulario } from "../../config/seccionesFormulario.js";
import IconoApp from "./IconoApp.jsx";
import { estadosPorControl, controles } from "../../config/controles.js";
import ExportarExcel from "./ExportarExcel.jsx";
import { leerConfiguracion } from "../../services/api/configuracion.js";

export function MarcoControl({ titulo, control, children }) {
  return (
    <section className="panel-control" data-control={control.clave}>
      <div className="titulo-control">
        <span className="icono-titulo">
          <IconoApp
            nombre={controles.find((c) => c.id === control.clave)?.icono}
          />
        </span>
        <h2>{titulo}</h2>
      </div>
      {control.vista === "lista" && (
        <button
          type="button"
          className="boton-secundario"
          disabled={control.ocupado}
          onClick={control.recargar}
        >
          Actualizar
        </button>
      )}
      {!control.cargado ? (
        <>
          <p role="status">Cargando registros…</p>
          {control.error && (
            <p className="mensaje-error" role="alert">
              {control.error}
            </p>
          )}
        </>
      ) : (
        <>
          {control.mensaje && (
            <p className="mensaje-exito" role="status">
              {control.mensaje}
            </p>
          )}
          {control.error && ["lista", "detalle"].includes(control.vista) && (
            <p className="mensaje-error" role="alert">
              {control.error}
            </p>
          )}
          {children}
        </>
      )}
    </section>
  );
}
export function ListaControl({
  control,
  tituloRegistro,
  subtitulo,
  crear = "Registrar ingreso",
  accionCerrar,
  puedeCerrar,
  puedeFirmar,
  alFirmar,
  ocultarCrear = false,
}) {
  const [busqueda, setBusqueda] = useState(""),
    [estado, setEstado] = useState("");
  const { filtrar } = control;
  useEffect(() => {
    filtrar({ buscar: busqueda, estado });
  }, [busqueda, estado, filtrar]);
  const filas = control.registros;
  return (
    <>
      {!ocultarCrear && <button
        type="button"
        className="boton-principal"
        onClick={() => control.abrir(null, "nuevo")}
      >
        {crear}
      </button>}
      <div className="filtros">
        <label htmlFor="buscar-control">
          Buscar por nombre, placa o contenido
        </label>
        <input
          id="buscar-control"
          maxLength={100}
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <label id="etiqueta-filtrar-control" htmlFor="filtrar-control">Estado</label>
        <Selector
          id="filtrar-control"
          value={estado}
          onChange={(e) => setEstado(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {(estadosPorControl[control.clave] || []).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Selector>
        <button
          type="button"
          className="boton-secundario"
          onClick={() => {
            setBusqueda("");
            setEstado("");
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <ExportarExcel
        tipo={control.clave}
        filtros={{ buscar: busqueda, estado }}
      />
      <p>{filas.length} registro(s) cargados</p>
      {control.siguiente && (
        <button
          type="button"
          className="boton-secundario"
          disabled={control.ocupado}
          onClick={control.cargarMas}
        >
          Cargar más registros
        </button>
      )}
      <div className="lista-registros">
        {!filas.length ? (
          <p>No hay registros que coincidan con la búsqueda.</p>
        ) : (
          filas.map((r) => (
            <article className="tarjeta" key={r.id}>
              <strong>{tituloRegistro?.(r) || r.nombre || r.placa}</strong>
              <p>{fechaLegible(r.fecha)}</p>
              {subtitulo && <p>{subtitulo(r)}</p>}
              <p>
                <span className="estado">{r.estado}</span>
              </p>
              <div className="acciones-tarjeta">
                <button
                  type="button"
                  className="boton-secundario"
                  onClick={() => control.abrir(r.id)}
                >
                  Ver detalle
                </button>
                {puedeFirmar?.(r) && (
                  <button
                    type="button"
                    className="boton-principal"
                    onClick={() => alFirmar(r)}
                  >
                    Firmar ingreso
                  </button>
                )}
                {puedeCerrar?.(r) && (
                  <button
                    type="button"
                    className="boton-principal"
                    onClick={() => control.abrir(r.id, "cierre")}
                  >
                    {accionCerrar || "Registrar salida"}
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </>
  );
}
function ChecklistCampo({ campo, opciones, exclusiva }) {
  const [seleccion, setSeleccion] = useState([]);
  const tieneExclusiva = exclusiva && opciones.includes(exclusiva);
  const equipos = opciones.filter(opcion => !tieneExclusiva || opcion !== exclusiva);
  const hayEquipos = equipos.some(opcion => seleccion.includes(opcion));

  function cambiar(opcion, marcado) {
    setSeleccion(actual => {
      if (!marcado) return actual.filter(valor => valor !== opcion);
      if (tieneExclusiva && opcion === exclusiva) return [opcion];
      return [...actual.filter(valor => valor !== exclusiva && valor !== opcion), opcion];
    });
  }

  return (
    <div role="group" aria-labelledby={`etiqueta-control-${campo.nombre}`}>
      <div className="lista-verificacion">
        {equipos.map((opcion, indice) => (
          <label className="lista-verificacion-opcion" key={opcion}>
            <input id={indice === 0 ? `control-${campo.nombre}` : undefined}
              type="checkbox" name={campo.nombre} value={opcion}
              checked={seleccion.includes(opcion)}
              onChange={e => cambiar(opcion, e.target.checked)} />
            <span>{opcion}</span>
          </label>
        ))}
      </div>
      {tieneExclusiva && (
        <div className="lista-verificacion-alternativa">
          <label className="lista-verificacion-exclusiva">
            <input id={equipos.length === 0 ? `control-${campo.nombre}` : undefined}
              type="checkbox" name={campo.nombre} value={exclusiva}
              checked={!hayEquipos && seleccion.includes(exclusiva)}
              disabled={hayEquipos}
              onChange={e => cambiar(exclusiva, e.target.checked)} />
            <span>{exclusiva}</span>
          </label>
        </div>
      )}
    </div>
  );
}

export function FormularioControl({
  campos,
  onGuardar,
  onVolver,
  ocupado,
  children,
  boton = "Guardar registro",
  minimos = {},
  opcionesPorCampo = {},
  opcionesExclusivas = {},
}) {
  const [error, setError] = useState("");
  const formulario = useRef(null);
  const vinculoPersona = useVinculoPersona(formulario);
  async function guardar(e) {
    e.preventDefault();
    if (ocupado) return;
    setError("");
    try {
      const f = new FormData(e.currentTarget),
        datos = {};
      for (const c of campos) {
        const seleccion = c.tipo === "checklist"
          ? f.getAll(c.nombre).map(valor => String(valor).trim()).filter(Boolean)
          : [];
        const exclusiva = opcionesExclusivas[c.nombre] ?? c.opcionExclusiva;
        if (exclusiva && seleccion.includes(exclusiva) && seleccion.length > 1)
          throw new Error(`Seleccione ${exclusiva} sin otros equipos.`);
        datos[c.nombre] = c.tipo === "checklist"
          ? seleccion.join("\n")
          : String(f.get(c.nombre) || "").trim();
        if (c.obligatorio && !datos[c.nombre])
          throw new Error(`Complete: ${c.etiqueta}.`);
        if (
          c.patron &&
          datos[c.nombre] &&
          !new RegExp("^(?:" + c.patron + ")$").test(datos[c.nombre])
        )
          throw new Error(`Revise: ${c.etiqueta}.`);
      }
      await onGuardar(datos, f);
    } catch (fallo) {
      setError(fallo.message || "No se pudo guardar.");
    }
  }
  return (
    <form ref={formulario} className="formulario" onSubmit={guardar}>
      <fieldset
        className="formulario-habilitado campos-control"
        disabled={ocupado}
        aria-busy={ocupado}
      >
        <button type="button" className="boton-secundario" onClick={onVolver}>
          Volver
        </button>
        <p className="nota-formulario">Los campos con * son obligatorios.</p>
        {seccionesFormulario(campos).map((seccion, i) => (
          <section className="seccion-formulario" key={seccion.titulo}>
            <div className="cabecera-seccion">
              <span className="numero-seccion">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h3>{seccion.titulo}</h3>
            </div>
            <div className="grilla-campos-formulario">
              {seccion.campos.map((c) => (
                <div
                  className={`campo${c.tipo === "textarea" || c.tipo === "checklist" ? " campo-amplio" : ""}`}
                  key={c.nombre}
                >
                  <label id={`etiqueta-${`control-${c.nombre}`}`} htmlFor={`control-${c.nombre}`}>
                    {c.etiqueta}
                    {c.obligatorio ? " *" : ""}
                  </label>
                  {c.tipo === "checklist" ? (
                    <ChecklistCampo campo={c}
                      opciones={opcionesPorCampo[c.nombre] || c.opciones}
                      exclusiva={opcionesExclusivas[c.nombre] ?? c.opcionExclusiva} />
                  ) : c.opciones ? (
                    <Selector
                      id={`control-${c.nombre}`}
                      name={c.nombre}
                      required={c.obligatorio}
                      defaultValue={
                        c.nombre === "base"
                          ? leerConfiguracion()?.dispositivo.base
                          : ""
                      }
                    >
                      <option value="">Seleccione…</option>
                      {(c.nombre === "base"
                        ? [leerConfiguracion()?.dispositivo.base].filter(
                            Boolean,
                          )
                        : (opcionesPorCampo[c.nombre] || c.opciones)
                      ).map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </Selector>
                  ) : c.tipo === "textarea" ? (
                    <textarea
                      id={`control-${c.nombre}`}
                      name={c.nombre}
                      rows={3}
                      required={c.obligatorio}
                    />
                  ) : c.catalogo ? (
                    <BuscadorCatalogo
                      tipo={c.catalogo}
                      id={`control-${c.nombre}`}
                      name={c.nombre}
                      required={c.obligatorio}
                      pattern={c.patron}
                      maxLength={c.longitud || (c.catalogo === 'vehiculos' ? 7 : 255)}
                      inputMode={c.nombre === 'dni' ? 'numeric' : undefined}
                      onSeleccionar={c.vincularPersona ? vinculoPersona.elegir : undefined}
                      onEditar={c.vincularPersona ? valor => vinculoPersona.editar(c.nombre, valor) : undefined}
                    />
                  ) : (
                    <input
                      id={`control-${c.nombre}`}
                      name={c.nombre}
                      type={c.tipo || "text"}
                      defaultValue={c.ahora ? fechaLocal() : ""}
                      required={c.obligatorio}
                      pattern={c.patron}
                      maxLength={c.longitud}
                      inputMode={
                        c.nombre === "dni" && c.longitud ? "numeric" : undefined
                      }
                      min={
                        c.tipo === "datetime-local"
                          ? fechaParaCampo(minimos[c.nombre])
                          : minimos[c.nombre]
                      }
                    />
                  )}
                  {c.ayuda && <small>{c.ayuda}</small>}
                </div>
              ))}
            </div>
          </section>
        ))}
        {children}
        {error && (
          <p className="mensaje-error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones-formulario">
          <button type="button" className="boton-secundario" onClick={onVolver}>
            Cancelar
          </button>
          <button type="submit" className="boton-principal">
            {ocupado ? "Guardando…" : boton}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
export function DatosControl({ registro, campos, titulo }) {
  return (
    <>
      {titulo && <h3>{titulo}</h3>}
      <dl className="datos-detalle">
        {campos.map((c) => (
          <div key={c.nombre}>
            <dt>{c.etiqueta}</dt>
            <dd>
              {c.tipo === "datetime-local"
                ? fechaLegible(registro[c.nombre])
                : registro[c.nombre] || "—"}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
export function VistaFirma({ firma, titulo = "Firma de ingreso" }) {
  const { url, error, reintentar } = useArchivoApi(firma?.archivo);
  const imagen = url || (typeof firma === "string" ? firma : firma?.imagen);
  if (!firma) return <p>Firma pendiente.</p>;
  return (
    <section className="firma-registrada">
      <h3>{titulo}</h3>
      {firma.fecha && <p>{fechaLegible(firma.fecha)}</p>}
      {imagen ? (
        <img src={imagen} alt={titulo} />
      ) : (
        <div><p role="status">{error || "Cargando firma…"}</p>{error && <button type="button" className="boton-secundario" onClick={reintentar}>Reintentar</button>}</div>
      )}
    </section>
  );
}
export function DetalleControl({ control, campos, children }) {
  const r = control.seleccionado;
  return r ? (
    <>
      <button
        type="button"
        className="boton-secundario"
        onClick={control.volver}
      >
        Volver
      </button>
      <p>
        <span className="estado">{r.estado}</span> · {fechaLegible(r.fecha)}
      </p>
      <DatosControl registro={r} campos={campos} />
      {children}
    </>
  ) : (
    <p>El registro ya no está disponible.</p>
  );
}

function ArchivoVista({ archivo }) {
  const { url, error, reintentar } = useArchivoApi(archivo);
  const nombre = archivo.name || archivo.nombre || "Archivo",
    tipo = archivo.type || archivo.tipo || "";
  return (
    <div className="archivo-control">
      {url && tipo.startsWith("image/") && <img src={url} alt={nombre} />}
      <p>{nombre}</p>
      {error && (
        <p className="mensaje-error" role="alert">
          {error}
        </p>
      )}
      {url && (
        <a
          href={url}
          download={
  /^(jpg|png|webp|pdf|doc|docx)$/.test(archivo.formato || "")
    ? `archivo.${archivo.formato}`
    : nombre
}
          target="_blank"
          rel="noopener noreferrer"
        >
          Ver o descargar
        </a>
      )}
    </div>
  );
}
export function AdjuntosControl({ archivos = [] }) {
  return (
    <div className="adjuntos-control">
      {archivos.map((a, i) => (
        <ArchivoVista key={i} archivo={a} />
      ))}
    </div>
  );
}
export function SeleccionarAdjuntos({
  archivos,
  onCambiar,
  titulo = "Fotografías",
  documentos = false,
  multiple = true,
  obligatorio = false,
  soloSustento = false,
  maximo = 20,
}) {
  const [error, setError] = useState("");
  const [procesando, setProcesando] = useState(false);
  const id = "adjuntos-" + titulo.replace(/\W/g, "");
  async function elegir(e) {
    const control = e.currentTarget;
    let nuevos = [...control.files];
    e.target.value = "";
    if (!nuevos.length || procesando) return;
    const validos = soloSustento
      ? nuevos.every(
          (f) =>
            /\.pdf$/i.test(f.name) ||
            ["image/jpeg", "image/png", "image/webp"].includes(f.type),
        )
      : documentos
        ? nuevos.every((f) => /\.(pdf|doc|docx)$/i.test(f.name))
        : nuevos.every((f) =>
            ["image/jpeg", "image/png", "image/webp"].includes(f.type),
          );
    if (!validos) {
      setError(
        soloSustento
          ? "Seleccione PDF o fotografía JPG, PNG o WebP."
          : documentos
            ? "Seleccione Word o PDF."
            : "Seleccione fotografías JPG, PNG o WebP.",
      );
      return;
    }
    if (nuevos.some((f) => f.type === "image/jpeg" && f.size > 5 * 1024 * 1024)) {
      setProcesando(true);
      setError("Procesando fotografías, espere un momento.");
      control.setCustomValidity("Espere a que termine de procesarse la fotografía.");
      try { nuevos = await Promise.all(nuevos.map((f) => prepararFotoSeleccionada(f))); }
      finally { control.setCustomValidity(""); setProcesando(false); }
    }
    if (nuevos.some((f) => f.size > 5 * 1024 * 1024)) {
      setError("Cada archivo debe pesar como máximo 5 MB.");
      return;
    }
    const todos = multiple ? [...archivos, ...nuevos] : nuevos;
    if (
      todos.length > maximo ||
      todos.reduce((n, a) => n + a.size, 0) > 30 * 1024 * 1024
    ) {
      setError(`Máximo ${maximo} archivos y 30 MB por envío.`);
      return;
    }
    setError("");
    onCambiar(todos);
  }
  return (
    <section className="seleccion-adjuntos">
      <label htmlFor={id} className="carga-archivo">
        <IconoApp nombre="subir" />
        <strong>
          {titulo}
          {obligatorio ? " *" : ""}
        </strong>
        <span>Seleccionar desde el dispositivo</span>
        <input
          id={id}
          type="file"
          onInvalid={e => { if (procesando) { e.preventDefault(); setError("Espere a que termine de procesarse la fotografía."); } }}
          accept={
            soloSustento
              ? ".pdf,image/jpeg,image/png,image/webp"
              : documentos
                ? ".pdf,.doc,.docx"
                : "image/jpeg,image/png,image/webp"
          }
          multiple={multiple}
          onChange={elegir}
        />
      </label>
      {(!documentos || soloSustento) && (
        <label className="carga-archivo">
          <IconoApp nombre="camara" />
          <strong>Tomar foto</strong>
          <span>Abrir la cámara del dispositivo</span>
          <input type="file" accept="image/*" capture="environment" onChange={elegir} onInvalid={e => { if (procesando) { e.preventDefault(); setError("Espere a que termine de procesarse la fotografía."); } }} />
        </label>
      )}
      <small>Máximo 5 MB por archivo.</small>
      {error && (
        <p className="mensaje-error" role="alert">
          {error}
        </p>
      )}
      {archivos.map((a, i) => (
        <div key={i} className="adjunto-seleccionado">
          <ArchivoVista archivo={a} />
          <button
            type="button"
            className="quitar-foto"
            onClick={() => onCambiar(archivos.filter((_, n) => n !== i))}
          >
            Quitar archivo
          </button>
        </div>
      ))}
    </section>
  );
}
