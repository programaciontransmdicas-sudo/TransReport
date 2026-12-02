| Carpeta o archivo | Para qué sirve |
| --- | --- |
| `src/config/` | PostgreSQL, Cloudinary y carga de `backend/.env`. |
| `src/middlewares/` | Autorización, recepción de archivos, parámetros de envío, identificador de petición y errores. |
| `src/services/operacionesService.js` | Infraestructura compartida: transacción, clave idempotente, conciliación y registro de operaciones/eventos. No contiene las reglas particulares de Rondas o Personal. |
| `src/services/cloudinaryService.js` | Comunicación con Cloudinary. La validación y los metadatos de los archivos están en `modules/archivos/`. |
| `src/services/arranqueService.js` | Verificación de esquema y fallos temporales al arrancar. |
| `src/services/migracionesService.js` | Aplicación controlada y comprobación de huellas de migraciones. |
| `src/utils/` | Tipos/primitivas de validación, reglas comunes y `ErrorHttp`. |
| `scripts/` | Comandos administrativos: migrar, habilitar equipos y limpiar/probar archivos. |
| `migrations/` | Los mismos cinco SQL existentes; su contenido no cambió. |
| `test/` | Pruebas del backend. |

## Persistencia compartida y transacciones

Personal, Llaves, Relevos, Rondas, Terceros y Activos comparten la tabla `transreport.registros`. Sus repositorios fijan el tipo correspondiente y delegan las operaciones repetidas a `modules/registros/repository.js`. Esto evita copiar el mismo INSERT/UPDATE en seis lugares.

Vehículos tiene sus tablas específicas. Todo su SQL y la reconstrucción de registros históricos se encuentran en `modules/vehiculos/repository.js`.

El controlador compartido `modules/registros/operacionController.js` recibe JSON/multipart, valida, calcula la huella y llama al ejecutor de transacciones. Los servicios de negocio reciben ese mismo cliente de transacción; no crean otra conexión para guardar parte de una operación.

El limitador de carga se crea una sola vez en `app.js` y se comparte entre módulos. Por eso se conserva el límite global de dos subidas multipart simultáneas.

## Ejecución y pruebas

Desde la raíz de TransReport:

```powershell
npm run dev:backend
npm test
npm run test:frontend
```

En otra terminal, el frontend sigue iniciándose con `npm run dev`. Los comandos existentes para migraciones y dispositivos se mantienen.

Antes de actualizar, ejecuta las migraciones pendientes. Se conservan las rutas existentes, los pendientes de envío, la idempotencia y los archivos firmados.

Las pruebas usan PostgreSQL embebido y proveedores simulados; la conexión a Neon y Cloudinary debe verificarse en la instalación real.
