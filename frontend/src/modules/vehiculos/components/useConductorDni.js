import { useEffect, useState } from 'react';
import { api } from '../../../services/api/cliente.js';

export function useConductorDni(dniInicial = '') {
  const [dni, setDni] = useState(String(dniInicial || '').replace(/\D/g, '').slice(0, 8));
  const [persona, setPersona] = useState(null);
  const [resultados, setResultados] = useState([]);
  const [estado, setEstado] = useState('');
  const [intento, setIntento] = useState(0);
  function cambiarDni(valor) {
    const limpio = String(valor).replace(/\D/g, '').slice(0, 8);
    if (limpio === dni) return;
    setPersona(null); setResultados([]); setEstado(''); setDni(limpio);
  }
  function elegirPersona(item) {
    const elegido = String(item?.dni || '');
    if (!/^\d{8}$/.test(elegido)) return;
    setPersona(null); setResultados([]); setEstado(''); setDni(elegido);
  }
  useEffect(() => {
    if (dni.length < 2) return;
    const controller = new AbortController();
    let activo = true;
    const timer = setTimeout(async () => {
      setEstado('buscando');
      try {
        if (dni.length < 8) {
          const params = new URLSearchParams({ q: dni });
          const respuesta = await api.pedir(`/api/catalogos/buscar/personal?${params}`, { signal: controller.signal });
          const filas = await respuesta.json();
          if (!activo) return;
          const coincidencias = (Array.isArray(filas) ? filas : []).filter(p => /^\d{8}$/.test(String(p.dni || '')) && String(p.dni).includes(dni));
          setResultados(coincidencias); setEstado(coincidencias.length ? 'resultados' : 'sin_resultados');
          return;
        }
        const respuesta = await api.pedir(`/api/catalogos/conductores/${dni}`, { signal: controller.signal });
        const { conductor } = await respuesta.json();
        if (!activo) return;
        const nombre = String(conductor?.nombre_completo || '').trim();
        if (!nombre || String(conductor?.dni) !== dni) { setPersona(null); setEstado('error'); return; }
        setPersona({ ...conductor, nombre_completo: nombre }); setEstado('encontrado');
      } catch (error) {
        if (!activo || controller.signal.aborted) return;
        setPersona(null); setResultados([]);
        setEstado(error.estado === 404 ? 'no_encontrado' : error.estado === 409 ? 'duplicado' : 'error');
      }
    }, 250);
    return () => { activo = false; clearTimeout(timer); controller.abort(); };
  }, [dni, intento]);
  const mensaje = estado === 'buscando' && dni.length === 8 ? 'Buscando DNI…'
    : estado === 'no_encontrado' ? 'No se encontró personal activo con este DNI.'
    : estado === 'duplicado' ? 'Este DNI está duplicado. Solicita que lo corrijan en el ERP.'
    : estado === 'error' ? 'No se pudo consultar el DNI. Revisa la conexión y reintenta.' : '';
  const verificado = Boolean(persona && String(persona.dni) === dni);
  return { dni, cambiarDni, elegirPersona, resultados, nombre: verificado ? persona.nombre_completo : '', verificado, estado, mensaje, reintentar: () => setIntento(n => n + 1) };
}
