# Taller de cerámica · candidata de revisión (sin pagos ni reservas públicas)

Ruta: `/taller/`. Página editorial CAT/ES/EN con el sistema de idioma y estilos compartidos, sin cambiar portadas, productos ni formularios existentes. La portada es la fotografía de taller entre olivos; para las sesiones se usan provisionalmente fotografías de piezas de CIM Studio (no representan las técnicas de modelado o esmaltado completas). Sustituirlas por fotografías propias de creación y esmaltado antes de publicar. Las tres fotografías locales derivan de archivos que ya estaban en el repositorio. La página lleva noindex hasta aprobación.

## Configuración sin inventar condiciones
- Precio en céntimos IVA incluido, capacidad positiva, ubicación, dos intervalos completos y ordenados (UTC ISO 8601 con milisegundos; el visitante y los correos ven Europe/Madrid), estado draft/published, open/closed.
- Texto aprobado por el estudio en tres idiomas: condiciones de reserva/cancelación (terms), privacidad específica del taller (privacy), recogida (collection), ausencia a una sesión (attendance), posibilidad de reservar/regalar para otra persona (gifting). No se muestran ediciones incompletas ni se pueden reservar.
- Las solicitudes ocupan plazas mientras estén pendientes o confirmadas. La cancelación libera plazas; no se reactiva una cancelada. Una reserva activa por correo y edición, con varias plazas en una misma reserva. Contactar con el estudio para ampliar si ya se ha reservado. Aprobar esta operativa antes de activar.
- La fecha/importe/condiciones de una edición con solicitudes no se cambian: se crea otra edición o se gestiona el cambio de forma individual con las personas afectadas. Sí se puede cerrar o ampliar el aforo. Mantener el número de revisión.
- No hay plazo inventado de caducidad de solicitudes ni política de cancelación. Deben definirse. Eliminar/anonimizar los datos cuando ya no sean necesarios según la política aprobada. No registrar los datos en logs.

## Seguridad y preparación del servicio
1. Crear una D1 **independiente** de formularios/cajita: aplicar `migrations/taller/0001_workshops.sql` primero a D1 de prueba, sin ejecutar migraciones del taller sobre FORMS_DB. Asociar el binding TALLER_TEST_DB solo a un entorno controlado de prueba. En producción, usar TALLER_DB privado, distinto del de prueba y de FORMS_DB.
2. Mantener los flags de `config/taller.vars.example` en false. Habilitar únicamente tras revisión del entorno exacto. En prueba: SITE_LIVE=false, CONTROLLED_TEST_MODE=true, TALLER_TEST_MODE=true y TALLER_TEST_ORIGIN idéntico a CONTROLLED_TEST_ORIGIN. Requiere protección Basic del middleware existente. La API solo acepta la base de prueba en ese origen exacto. El host de producción es exclusivamente https://cimstudio.es, nunca una vista previa.
3. Configurar Turnstile del taller para el dominio exacto y verificar la acción workshop. Claves secretas en Cloudflare, nunca en Git. TALLER_DATA_KEY: clave AES-GCM de 32 bytes en base64; guardar copia segura, sin ella no se pueden leer contactos. Se usa HMAC para idempotencia/identidad y rate limit, así como consentimiento versionado y cifrado autenticado de datos de contacto.
4. Tras revisar privacidad, configuraciones y pruebas: desplegar por separado el worker opcional `workers/workshop-mail.js` con binding privado, claves y trigger periódico; mantener TALLER_MAIL_ENABLED=false. La cola, generada de forma atómica, mantiene claves de idempotencia Resend y evita reintentos automáticos después de 23 h; un estado review requiere comprobación humana.
5. No configurar una sesión de Stripe ni usar el checkout de cajita para el taller. La reserva conserva precio unitario y cantidad exactos en el servidor; en una segunda fase un pago deberá referenciar el ID, comprobar importe total/moneda y webhook firmado, y confirmar exclusivamente cuando corresponda según la política aprobada. La confirmación administrativa no implica cobro. No se crean facturas ni pedidos de CIM Production desde aquí, hasta aprobar dicha integración.
6. No activar ni desplegar producción sin autorización de Cati. El build publica solo los archivos de la ruta y las imágenes seleccionadas. No se cambia CSP ni se añade un proveedor de analítica; Cloudflare Web Analytics existente podrá medir visitas si está habilitado. Los recuentos agregados se obtienen mediante workshop_conversion_counts, con fuente normalizada (instagram/direct/other) sin persistir UTM arbitrarios ni datos de contacto.

## Gestión privada de datos
No se añade aún un panel web administrativo. El endpoint de administración /api/taller/admin queda deshabilitado de fábrica. Tras autorizar TALLER_ADMIN_ENABLED, autenticar cada solicitud con el encabezado X-Workshop-Admin configurado en el gestor de secretos (además de Basic en el entorno controlado). No usar tokens en la URL o el navegador público. Respuestas sin caché; nunca compartirlas. 
- GET sin parámetros: ediciones con todos los campos y plazas ocupadas.
- GET ?edition=identificador: referencias, estado y plazas sin datos personales.
- GET ?reservation=UUID: detalle privado con datos descifrados y términos aceptados.
- POST {"action":"saveEdition","expectedRevision":0,"edition":{...}}: crear con campos y valores reales (0 para nueva). Para actualizar, enviar todos los campos y la revisión actual; la API eleva la revisión y protege las condiciones contratadas. Los borradores pueden contener valores nulos. Los nombres de los campos se encuentran en la migración.
- POST {"action":"transition","id":"UUID","state":"confirmed"} o cancelled: cambia el estado de una solicitud. La primera confirmación añade un aviso de cliente a la cola. Nunca se reabre una cancelada.
- La notificación interna se dirige a pedidos@cimstudio.es con referencia, las dos fechas y cantidad. No incluye datos de contacto; se consultan de forma autorizada en el registro privado. No se ha configurado ningún correo real.
- Decidir quién administra solicitudes, plazo de confirmación, política de cancelación y recogida. Panel de gestión simplificado para Cati y Magda opcional antes de abrir.

## Validación
`sh scripts/build-preview.sh`
`npm test`
`PLAYWRIGHT_MODULE=/ruta/a/playwright CHROMIUM_EXECUTABLE=/ruta/a/chromium node scripts/test-workshop-browser.mjs`
`node scripts/test-public-forms.mjs` (con Chromium/Playwright disponibles).
Los tests usan datos ficticios únicamente, SQLite local y proveedores simulados, nunca claves/datos reales. No se han aplicado migraciones a Cloudflare, no se han enviado avisos y no se han activado cobros.
