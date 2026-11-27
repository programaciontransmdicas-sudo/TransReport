import { exigir } from "../../utils/reglas.js";

export async function obtenerPersonalActivoUnico(cliente, dni) {
  const { rows } = await cliente.query(
    `SELECT id, nombre_completo, dni, area FROM public.personal
     WHERE dni::text = $1 AND lower(btrim(estado)) = 'activo'
     ORDER BY id LIMIT 2`,
    [dni],
  );
  exigir(rows.length === 1 && String(rows[0].nombre_completo || "").trim(),
    `El DNI ${dni} no corresponde a una persona activa única en el catálogo.`, 409);
  return rows[0];
}

export function exigirPersonalPermitido(personal) {
  exigir(!/mantenimiento/i.test(String(personal.area || "")),
    "El personal de mantenimiento no está habilitado para nuevos ingresos en esta lista.", 409);
}
