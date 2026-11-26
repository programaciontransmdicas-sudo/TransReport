import { useEffect, useRef, useState } from 'react';
import '../../../components/catalogos/buscadorCatalogo.css';

export default function BuscadorDniConductor({ conductor, id }) {
  const [abierto, setAbierto] = useState(false);
  const cierre = useRef(null);
  useEffect(() => () => clearTimeout(cierre.current), []);
  const sugerencias = abierto && conductor.dni.length >= 2 && conductor.dni.length < 8;
  return <div className="catalogo-buscador" onFocus={() => clearTimeout(cierre.current)}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) { clearTimeout(cierre.current); cierre.current = setTimeout(() => setAbierto(false), 400); } }}>
    <div className="catalogo-caja">
      <svg className="catalogo-lupa" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>
      <input id={id} name="dni" className="catalogo-entrada" value={conductor.dni} onChange={e => { conductor.cambiarDni(e.target.value); setAbierto(true); }} onFocus={() => setAbierto(true)} onKeyDown={e => { if (e.key === 'Escape' && abierto) { e.preventDefault(); e.stopPropagation(); setAbierto(false); } }} pattern="[0-9]{8}" maxLength={8} inputMode="numeric" autoComplete="off" required />
      {sugerencias && ['buscando','resultados','sin_resultados'].includes(conductor.estado) && <div className="catalogo-resultados" aria-live="polite">
        {conductor.estado === 'buscando' && <p>Buscando coincidencias…</p>}
        {conductor.estado === 'sin_resultados' && <p>No se encontraron coincidencias.</p>}
        {conductor.estado === 'resultados' && <><div className="catalogo-encabezado">PERSONAL ENCONTRADO</div><ul>{conductor.resultados.map(item => <li key={item.id}>
          <button type="button" onClick={() => { clearTimeout(cierre.current); conductor.elegirPersona(item); setAbierto(false); }}>
            <span className="catalogo-icono" aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a7 7 0 0 1 14 0v1"/></svg></span>
            <span className="catalogo-contenido"><strong>{item.nombre_completo}</strong><span>DNI: {item.dni}{item.cargo ? ` · ${item.cargo}` : ''}</span></span>
          </button>
        </li>)}</ul></>}
      </div>}
    </div>
    <small>Escribe parte del DNI y elige una coincidencia, o completa los ocho dígitos.</small>
    {conductor.mensaje && <small role="status">{conductor.mensaje} {conductor.estado === 'error' && <button type="button" className="boton-secundario" onClick={conductor.reintentar}>Reintentar</button>}</small>}
  </div>;
}
