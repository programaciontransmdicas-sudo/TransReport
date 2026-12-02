  "nombre": "APELLIDOS Y NOMBRES",
  "dni": "12345678",
  "fechaSalida": "2026-10-28",
  "empresa": "Empresa tercera",
  "responsableSitio": "Responsable in situ",
  "area": "HSE",
  "horaIngreso": "08:00",
  "motivo": "Visita"
}
```

`area` es opcional: Operaciones, HSE, GTH, Contabilidad, SIG, Administración, Mantenimiento o Log. Los otros campos del formato son obligatorios. Para grupos, separar nombres con `/` y enviar un DNI de ocho dígitos por persona, separados por `/`, coma, punto y coma o salto de línea. Se rechazan DNI duplicados.

La fecha de salida declarada no puede ser anterior al ingreso. La acción de salida real usa `{ revision, salida, observaciones }` y se conserva aparte como `salidaReal`, sin sustituir la fecha declarada en el formato.

## Activos

Multipart con un archivo obligatorio `sustento` (imagen JPG/PNG/WebP o PDF). JSON:

```json
{
  "fecha": "2026-10-27T08:00",
  "movimiento": "Salida",
  "nombre": "Persona que retira",
  "area": "HSE",
  "motivo": "Trabajo",
  "documento": "Factura",
  "numero": "F001",
  "autoriza": "Responsable",
  "retorna": "Sí",
  "fechaPrevista": "2026-10-28",
  "agente": "AB",
  "observaciones": "",
  "bienes": [
    { "descripcion": "Equipos", "cantidad": 2, "series": ["SERIE-1", "SERIE-2"] },
    { "descripcion": "Cajas", "cantidad": 3, "series": [] }
  ]
}
```

Área: Mantenimiento/HSE/Administración/Logística/Operaciones. Movimiento: Ingreso/Salida. Documento: los nueve documentos del formulario aprobado. `fechaPrevista` y observaciones son opcionales. Cada bien recibe un UUID o admite un `id` UUID proporcionado por el cliente. Cantidad entera positiva; series vacías o una por unidad. No pueden repetirse series dentro del movimiento. El estado será Pendiente de retorno si es salida con retorno; en los demás casos, Cerrado.

Retorno JSON:

```json
{
  "revision": 1,
  "retorno": "2026-10-27T12:00",
  "recibe": "Agente",
  "documentoRetorno": "F001",
  "observaciones": "",
  "seleccion": {
    "UUID_DEL_BIEN_SERIALIZADO": { "series": ["SERIE-1"] },
    "UUID_DEL_BIEN_SIN_SERIES": { "cantidad": 1 }
  }
}
```

Usar los UUID recibidos en `bienes` del registro. Se comprueba pertenencia, saldo, series ya devueltas, fecha y revisión. No se reenvía ni sustituye la lista completa de bienes. El historial se acumula y se pasa a Retornado cuando el saldo es cero. Cada nueva entrega usa una clave de envío distinta.

## Llaves

Recojo JSON: `fecha`, `nombre`, `cargo`, `placa`, `agente`; opcionales `id`, `base`, `identificacion`, `observaciones`. Estado Fuera de garita. Un solo recojo abierto por placa.

Devolución JSON: `{ "revision": 1, "devolucionFecha": "2026-10-27T12:00", "recibe": "Agente", "observaciones": "" }`. Estado Devuelta. Para otro responsable, devolver y realizar un recojo nuevo. No se admiten firmas.

## Relevos

JSON con `nombre`, `pendientesAnterior`, `incidentes`, `movimientos`, `equipos`, `acciones`, `observaciones`. La app muestra `pendientesAnterior` con la etiqueta **Pendientes**; se conserva la clave para mantener el historial y los envíos pendientes. `novedades` es opcional. También son opcionales `id`, `base` y `fecha`; si falta la fecha se utiliza el instante del servidor. Estado Registrado.

## Rondas

Multipart con `evidencias` repetido por cada imagen, mínimo una de día o seis de noche, máximo veinte. Campos JSON obligatorios: `fecha`, `fin`, `tipo` (Programada/Inopinada), `turno` (Día/Noche), `nombre`. Opcionales: `id`, `base`, `seguimiento`.

La app ya no muestra ni envía Zona/recorrido, Novedades o condiciones identificadas, Acciones realizadas/atención inicial, Comunicación de novedades, Pendientes para seguimiento ni el checklist. Los campos antiguos `zona`, `hallazgos`, `acciones`, `comunicacion`, `pendientes` y `verificaciones` siguen aceptándose de forma opcional para recuperar operaciones pendientes de versiones anteriores. El historial guardado no se elimina.

`verificaciones` es una lista sin duplicados que admite exclusivamente los diez puntos del checklist del formulario. La fecha de término no puede ser anterior al inicio. Estado Con pendientes cuando se informa `pendientes`; en caso contrario, Registrada. El requisito de fotografías se valida por cantidad y formato; no se realiza reconocimiento del texto Time Mark en la imagen.

## Consultas y archivos

Listados: `{ registros, siguiente }`. Filtros opcionales `estado`, `buscar`, `limite` (1 a 100), `cursor`, `desde`, `hasta`. `desde` y `hasta` filtran por la fecha del movimiento inicial del registro, con límites de día en Perú; `hasta` incluye ese día. Para vehículos históricos se utiliza la fecha del ingreso o, si no existe, de la salida. Los registros sin fecha interpretable no aparecen al aplicar un filtro de fecha. Orden de recepción descendente y UUID como desempate. Para otra página, conservar filtros y enviar `cursor=siguiente`.

Personal admite además `firmaPendiente=true` o `false`. `/api/firmas/pendientes` equivale al listado de Personal con `firmaPendiente=true`.

Los adjuntos contienen `{ id, nombre, tipo, formato, bytes, url }`. `url` es una ruta de esta API que requiere un equipo autorizado; responde con contenido binario. Para mostrar una imagen desde la app, descargar con `fetch` autorizado y convertir la respuesta en Blob. Los archivos de Word/PDF se entregan como adjuntos. No se devuelven enlaces permanentes públicos ni credenciales de Cloudinary.

Las exportaciones admiten los filtros del listado salvo cursor; máximo 5000 registros por archivo. Excel limita el detalle a 100000 filas para mantener un uso acotado de recursos. Acotar fechas cuando se supere ese tamaño. El Excel conserva las series en filas individuales y no inserta fórmulas desde los textos recibidos.

## Errores

Formato: `{ mensaje, solicitudId, campos? }`. `X-Request-Id` permite correlacionar el fallo. No se devuelven contraseñas, tokens, SQL ni detalles internos del proveedor.

| Estado | Significado |
| --- | --- |
| 400 | JSON/multipart/cursor incorrecto. |
| 401 | Solicitud sin autorización válida. |
| 403 | Equipo, base u origen no autorizado. |
| 404 | Ruta, registro o archivo no disponible. |
| 409 | Duplicado, revisión antigua, movimiento cerrado o clave reutilizada con otro contenido. |
| 413 | Tamaño o exportación excesivos. |
| 415 | Tipo de petición no admitido. |
| 422 | Campos, fechas, archivos o reglas de negocio incorrectos. |
| 429 | Límite de solicitudes; esperar el intervalo indicado. |
| 500/502/503 | Fallo interno, del proveedor o resultado no confirmado: conservar y reintentar el mismo envío. |

Si el commit pudo haberse aplicado pero su respuesta se perdió, se conservan los archivos. El reintento con la misma clave recupera el resultado aceptado. Si la reversión está confirmada antes del commit, se intentan eliminar las subidas realizadas. Las incidencias de limpieza o resultado incierto se identifican en los logs por sus códigos técnicos; el comando administrativo de limpieza permite conciliar huérfanos antiguos sin borrar adjuntos referenciados.