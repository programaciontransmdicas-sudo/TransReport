# TransReport — Seguridad Patrimonial y PWA

Esta entrega incluye la aplicación instalable y el backend organizado por módulos. Para preparar la presentación, conservar tu configuración e instalarla, sigue [LEEME_PWA.md](LEEME_PWA.md). Desde la raíz, `npm run dev:backend` inicia la API y, en otra terminal, `npm run pwa` compila y abre la vista previa en el puerto 5173. El frontend compilado está en `frontend/dist`. Consulta las migraciones pendientes antes de actualizar cada instalación.

La app conserva el diseño claro aprobado y el camión con sus cinco vistas. Sus cinco controles son Vehículos, Personal, Llaves, Relevos y Rondas. Por defecto, el acceso se habilita por navegador mediante un código de un solo uso; no se solicita usuario ni dirección del servidor al operador.

Terceros y Activos se retiran de la navegación, los formularios y el historial de la app. Sus datos y operaciones del backend se conservan para la futura integración con el ERP; esta actualización no desarrolla ese módulo del ERP.

Rondas pregunta primero si se presentaron anomalías. Si respondes No, solicita los datos de la ronda sin seguimiento ni fotografías. Si respondes Sí, incluye anomalías, responsable de seguimiento y evidencias (mínimo una foto de día o seis de noche). Ya no solicita Zona/recorrido, Novedades o condiciones identificadas, Acciones realizadas/atención inicial, Comunicación de novedades, Pendientes para seguimiento ni el checklist.

En Relevo de turnos, «Pendientes de turno anterior» pasa a llamarse «Pendientes» y sigue siendo obligatorio. Se mantiene su clave interna para conservar historial y reintentos.

## Actualizar e iniciar

Conserva el archivo `backend/.env` existente y ejecuta `npm ci`, `npm run migrate` y `npm run dev:backend` desde la raíz. En otra terminal ejecuta `npm run dev`. La migración 014 agrega una función para filtrar por fecha de movimiento sin modificar registros existentes.

Por defecto `ACCESO_DISPOSITIVOS=credencial`. El administrador genera un código de habilitación para cada navegador:

```powershell
npm run dispositivo -- --nombre "Tablet de prueba" --base "Peruarbo"
npm run dispositivo -- --listar
npm run dispositivo -- --vincular "UUID_EXISTENTE"
npm run dispositivo -- --revocar "UUID_DEL_EQUIPO"
```

El código vence a los 15 minutos y es de un solo uso. Al vincular un navegador existente se conserva el UUID necesario para recuperar envíos pendientes. La credencial dura 180 días y puede revocarse. No compartas códigos ni credenciales.

La modalidad `ACCESO_DISPOSITIVOS=red` existe para redes privadas; requiere que la IP del equipo esté asignada en la base de datos y que los proxies confiables estén correctamente configurados. El comando actual de administración no acepta `--ip` ni `--asignar-ip`. Con `NODE_ENV=production`, el servidor exige la modalidad por credencial.

## Orígenes, proxies y despliegue

Se recomienda servir la aplicación y la API desde el mismo origen mediante un proxy, como el configurado en `vercel.json`. Incluye el origen exacto del frontend, sin barra final, en `CORS_ORIGINS`. Declara en `PROXIES_CONFIABLES` únicamente las IP exactas de proxies propios. Mantén HTTPS y restringe el acceso de red según corresponda.

Si se compila con `VITE_API_URL` apuntando a otro origen, añade el origen del frontend a `CORS_ORIGINS`. Para dominios de sitios diferentes en producción se requiere además `COOKIE_ENTRE_SITIOS=true`, HTTPS y `NODE_ENV=production`. Los navegadores que bloquean cookies de terceros pueden impedir esta modalidad; en ese caso usa el proxy del mismo origen. No habilites esa opción sin necesidad.

## Conexión con Neon

`DATABASE_URL` permanece en `backend/.env`, con sus parámetros SSL originales. La espera por conexión sube de 10 a 30 segundos; al arrancar se reintentan hasta tres veces los fallos temporales. Las tablas/columnas ausentes no se reintentan y muestran la indicación de ejecutar `npm run migrate`.

Si siguen agotándose los reintentos, hay que revisar la accesibilidad de Neon, la conexión de red y la cadena configurada: ampliar el tiempo no resuelve una dirección incorrecta o un acceso bloqueado. Nunca se desactiva la validación SSL para resolver el error.

## Datos y envíos pendientes

PostgreSQL conserva los controles en el esquema `transreport` y consulta los catálogos del ERP en `public`. Cloudinary conserva los adjuntos. La API mantiene filtros, revisiones, auditoría, Excel y aislamiento entre bases.

Los envíos pendientes en IndexedDB se conservan con sus mismos datos, archivos y claves. Para recuperar uno existente, habilita el navegador con el **mismo UUID** de dispositivo anterior: cambiar a otro identificador no permite reutilizar su reintento. La app mantiene la opción «Recuperar envío» y no confirma un registro hasta recibir respuesta del backend.

Los registros de las antiguas versiones que guardaban únicamente en el navegador no se importan automáticamente.

## Comprobaciones

```powershell
npm test
npm run test:frontend
npm run build
```

Las verificaciones cubren acceso de dispositivos, rechazo de equipos ajenos, cabeceras falsas, bases separadas, los cinco controles de la app, las operaciones conservadas para el ERP y recuperación de envíos. Usan SQL embebido y un transporte de archivos simulado; no modifican tus servicios reales. La conexión a tu cuenta de Neon y Cloudinary debe comprobarse en tu instalación.

La publicación de la app en la red de la empresa y la preparación de la PWA siguen siendo pasos de despliegue. Esta entrega no publica servicios.


Las verificaciones cubren acceso por IP, rechazo de equipos ajenos, cabeceras falsas, bases separadas, los cinco controles de la app, las operaciones conservadas para el ERP y recuperación de envíos. Usan SQL embebido y un transporte de archivos simulado; no modifican tus servicios reales. La conexión a tu cuenta de Neon y Cloudinary debe comprobarse en tu instalación.

La publicación de la app en la red de la empresa y la preparación de la PWA siguen siendo pasos de despliegue. Esta entrega no publica servicios.
