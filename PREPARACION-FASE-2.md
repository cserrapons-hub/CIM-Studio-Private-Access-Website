# Preparación comercial de CiM Studio · Fase 2

## Candidato y precios

- Web desde la Fase 1 publicada, commit `27b3936`. La portada, el selector, los estilos, las solicitudes de muestras y los recursos legales de Fase 1 se conservan. Se incorpora el código comercial de la PR web #32 en una rama aislada. El checkout real de cimstudio.es continúa cerrado.
- CIM Production desde el main remoto `8c539fa`, con el receptor de la PR #31 y la denominación de `050e1e1`. Los nuevos pedidos guardan «Set de dos tazas de cortado» en su instantánea. Los anteriores conservan la denominación con la que se registraron. La migración preserva los orígenes manual, proforma y pedido web, la secuencia, las series y los PDF emitidos.
- En Mallorca, el precio pasa de 58 € a 70 € a las 00:00 del 1 de enero de 2027. Envío de 10,40 € por set, IVA incluido. Un cupón de bienvenida de 7 € y dos recompensas adicionales de 7 €, con máximo de tres cupones y 21 € por set. Los cupones históricos mantienen su importe. Recogida gratuita el 24 de diciembre para compras hasta el 16, y el 4 de enero para compras del 17 al 31, de 15:00 a 18:00. El siguiente intervalo de recogida necesita una fecha comercial antes de habilitar compras de enero con recogida.

## Evidencias

- Verificadas las fronteras horarias, los importes, la validez de los cupones históricos, la reserva hasta pago confirmado o caducidad y los reintentos de conciliación. La prueba web hizo una entrega HTTP al receptor CIM Production local aislado con los proveedores Stripe y Resend simulados.
- Recepción HTTP local con reintentos, payload inconsistente y comprobación del registro. Un set por 58,00 € con recogida, un set por 68,40 € con envío, un set por 51,00 € con cupón y recogida, dos sets por 129,80 € con un cupón y envío, y tres sets por 184,20 € con tres cupones y envío. Cada caso devolvió un único pedido. No se crearon facturas ni series en esa base de integración.
- La suite web incluye modo real simulado: rechazo de credenciales de prueba, exclusión de pedidos Sandbox de la cola real, y conciliación idempotente aunque el interruptor de nuevas compras esté apagado.
- Las pruebas de CIM Production comprueban borradores, PDF, series, proformas e historial en bases desechables. En Windows, el ejecutor local necesita cerrar conexiones SQLite antes de borrar copias. Las pruebas de arranque Render y limpieza selectiva requieren Linux. La prueba de enlaces simbólicos requiere permiso de Windows o Linux.
- El Render Sandbox responde. El checkout de Pages Sandbox requiere autenticación. La compra conectada y el reembolso de la nueva combinación de revisiones se deben verificar allí antes de lanzar. No se reutiliza el resultado de otro commit como evidencia de esta combinación.

## Bienvenida y suscriptores de Fase 1

La bienvenida de Resend de las altas nuevas requiere `REFERRAL_WELCOME_ENABLED` y una fecha explícita `REFERRAL_WELCOME_START` en la web. El conciliador espera la comprobación de contacto activo y DOI, conserva la atribución y usa un identificador de cupón único. Las variantes CA, ES y EN usan el idioma del consentimiento. Revisar en entregas reales que Resend no reescribe los enlaces privados. El enlace de baja actual abre una solicitud por correo a administración, que debe tramitar y verificar la baja en GetResponse. Mantener el DOI nativo y utilizar los segmentos oficiales para comprobar el idioma.

Los contactos de Fase 1 no recibirán un cupón ni correo automáticamente al activar la fecha. Propuesta para el lanzamiento: ofrecerles una solicitud individual del descuento. Antes de emitirlo, verificar que su alta corresponde a la ventana de Fase 1, sigue activa en la lista oficial, que acredita su dirección y que no posee el cupón de bienvenida. Reutilizar la unicidad por titular y entregar un solo correo en su idioma. La solicitud individual de ese grupo todavía no está implementada y no se ha ejecutado un envío retroactivo.

## Secuencia previa a la autorización comercial

1. Ejecutar la suite Linux y probar ambas revisiones juntas con Render y Pages Sandbox, conservando copias verificadas y la numeración de pruebas separada. Repetir recogida, envío, varios sets, un cupón, pago fallido, expiración y un reembolso Sandbox. Confirmar el pedido, acuse, aviso, borrador y conciliación.
2. Cerrar el procedimiento de reembolso del pedido web pagado. La caducidad libera reservas en D1 sin consumir cupones. El reembolso Stripe de un pago ya completado no actualiza automáticamente CIM Production ni restituye cupones. Verificar el flujo de rectificación y registro de referencia del reembolso, evitando borrar el pedido o la factura original.
3. Revisar las dos fotos definitivas opcionales de la página de venta: taza sostenida en la mano e interior con el sello de la cabra. Las plantillas ya omiten esos espacios si faltan los archivos definitivos. El diseño no requiere modificar la portada ni sustituir la foto original del set.
4. Antes de abrir la venta, comprobar recepción web en modo correcto en el servicio CIM Production definitivo, sin activar emisión fiscal de prueba sobre la base real. Verificar claves y secretos en sus gestores, webhook firmado con `checkout.session.completed` y `checkout.session.expired`, entrega y repetición del acuse, destino de la cola y Worker de conciliación. Mantener separados Stripe Sandbox y el modo real. Las claves de activación `CAJITA_LIVE_ENABLED` y `CAJITA_LIVE_VERIFIED` permanecen en falso. [Eventos y entrega de Checkout](https://docs.stripe.com/payments/checkout/fulfillment)
5. Tras la autorización final, activar por orden el receptor, la conciliación y el checkout. Hacer una única compra real previamente autorizada de un set por recogida, por 58 € durante la promoción o 70 € después. Antes de pagar, confirmar el total y que el consentimiento no crea ninguna recomendación. Verificar en Stripe que hay un solo pago; cotejar en D1 y CIM Production el mismo importe, IVA, dirección o recogida, descuentos, saldo cero y un solo pedido. Si falla, cerrar nuevas sesiones y conservar el conciliador para pagos ya aceptados. Cualquier reembolso real de esa compra requiere el alcance acordado en la autorización.

## Resultados finales de esta revisión

- Web `1ebd14e`: 277 pruebas superadas. CIM Production `dfcc47b`: 302 pruebas superadas en Linux, incluidas las comprobaciones de migración, facturación y arranque. Ejecución: https://github.com/cserrapons-hub/Cim-Production/actions/runs/48314279331.
- Stripe Sandbox: destino activo para `checkout.session.completed` y `checkout.session.expired` en `cim-referrals-test.pages.dev`. El panel mostró una tarea vencida de verificación de propiedad de la empresa con impacto declarado en pagos y transferencias. El estado definitivo del requisito y el webhook real deben comprobarse antes de programar la compra controlada.
- Cloudflare: el checkout público sigue cerrado. Faltan los secretos de autenticación del receptor y del conciliador real. Ambas revisiones integradas siguen sin desplegarse; la prueba conectada de la pareja de candidatos sigue pendiente.

## Despliegue conectado y reversión coordinada · 9 de diciembre de 2026

| Comprobación | Resultado |
| --- | --- |
| Cloudflare Pages Sandbox | `3291bb3`, despliegue `521afff3-2ced-49f2-a85f-1b0af849674c`. El origen estable sigue exigiendo acceso privado (401 sin autenticación). |
| CIM Production Sandbox | Render confirmó despliegue activo de `dfcc47b`, y /login devuelve 200. La versión anterior era `050e1e1`. |
| Copia de D1 Sandbox | Exportación SQL restaurada en SQLite en memoria con `integrity_check=ok`. SHA-256 `cbfbf6243754f0c2f9ff6af15cddd82a45731ef698c9ed08e5887b22b011f41a`. La copia contiene datos privados y se conserva fuera de Git. Se comprobó que ya existen las columnas comerciales y tablas de conciliación requeridas. |
| Copia de Render Sandbox | SQLite Backup API para base y libro de facturación en `/var/data/fase2-backup-20261209T145531Z`, ambas verificadas con `integrity_check=ok`. |
| Stripe real | Workbench muestra un webhook habilitado en /api/webhooks/stripe para `checkout.session.completed` y `checkout.session.expired`. En el panel real, Empresa → Estado de la cuenta muestra «No hay tareas activas para completar». El aviso vencido se observó en el contexto de prueba. Hace falta confirmar las capacidades efectivas de cobros y transferencias antes de abrir ventas. |
| Web pública | El checkout devuelve `available:false` y `test:false`. No se desplegó la campaña ni se aplicaron migraciones de esta fase en producción. |
| Recogida | Se mantienen el 24 de diciembre y el 4 de enero. El candidato actualizado comunica por correo la fecha futura cuando no existe ventana aprobada y conserva la fecha de D1 como nula. Suite web 277/277. |
| Compra y correos conectados | Pendientes de completar tras el despliegue. El estado correcto de Stripe por sí solo no acredita ni el pedido único ni la entrega del correo. |
| Cancelaciones y reembolsos | La expiración está cubierta en regresión. Sigue pendiente el tratamiento de reembolsos de pedidos pagados, parciales y totales, en D1, CIM Production y cupones. |

### Orden de ejecución después de la autorización final

1. Registrar revisiones, despliegues y configuración efectiva por nombre, incluida la lista oficial, los segmentos y el destino del cron. Mantener el checkout y la bienvenida comercial cerrados. Registrar el saldo de la cola y conservar los webhooks existentes.
2. Exportar D1 pública y comprobar una restauración aislada con integridad, recuentos de pedidos, cupones y consentimientos. Copiar mediante SQLite Backup API la base y el libro fiscal de Render. Conservar un respaldo privado de los adjuntos, registrar sus huellas y cotejar muestras de pedidos, facturas, series y numeración. Registrar la revisión de Render y el despliegue Pages asociados antes de aplicar cambios. Las copias de Sandbox no sustituyen estos respaldos.
3. Aplicar solo las migraciones faltantes que hayan pasado sobre copias representativas. Actualizar primero el receptor y luego Pages. Mantener iguales el DOI, los segmentos oficiales y sus idiomas. Comprobar la cola firmada y los valores de activación en falso antes de abrir checkout. Los secretos del receptor y del cron se cargan directamente en sus gestores, con valores diferentes de Sandbox.
4. Si hay una incidencia, cerrar nuevas sesiones y pausar la bienvenida. Conservar la recepción y conciliación de los pagos ya efectuados. Volver a la revisión anterior de Pages y al artefacto anterior de Render solo después de comprobar su compatibilidad con el esquema migrado. En este Sandbox, los retornos de código son Pages `15a784ee-2efa-4577-85ec-a972fba6c2cc` y Render `050e1e1`. En producción, el retorno de web es el despliegue validado de `27b3936`. Reservar la restauración de datos para corrupción confirmada y cotejar antes todos los pedidos, pagos, consentimientos y cupones posteriores al respaldo para evitar su pérdida.

### Reclamación individual de la cohorte de Fase 1

El flujo propuesto reutiliza el enlace de acceso privado existente para acreditar la titularidad. La solicitud debe ser iniciada por la propia persona y responder siempre de forma genérica antes de autenticarla. Tras autenticarla, el servidor debe cotejar un consentimiento de newsletter de Fase 1 en D1, la confirmación y actividad actual en la lista oficial, y el historial de cupones en cualquier estado, incluidos los canjeados o reservados. El límite temporal debe venir de los registros fiables de alta, con hora de Mallorca para la presentación y comparaciones UTC en el servidor. La emisión debe compartir la misma clave única por titular y tipo de bienvenida que el flujo de nuevas altas. Los canjes y recompensas históricos se conservan. La entrega, si se autoriza, se encola una sola vez en el idioma del consentimiento y bajo su propio interruptor, apagado de forma predeterminada. Queda pendiente su implementación y prueba con cohortes sintéticas de fechas límite, bajas y solicitudes simultáneas. No se concedieron cupones ni se contactó a suscriptores históricos.

### Verificación del pedido Sandbox · 10 de diciembre de 2026

El usuario ejecutó los dos intentos en la misma sesión. La página confirmó la referencia `cadcadfd-55fc-4b7f-82fb-a56546b2a139` con recogida el 24 de diciembre. D1 devuelve exactamente una fila `paid`, `live=0`, 5.800 céntimos de producto, 0 de transporte, una unidad y cero cupones. La conciliación registra el pedido 23 de CIM Production con entrega y sin error. D1 contiene dos aceptaciones de Resend. Aún falta corroborar el rechazo en los eventos de Stripe y la entrega final en el buzón.

La solicitud de Fase 1 tiene una ruta de escritura autenticada desde el panel, protegida por alcance de origen, límite de frecuencia y titularidad del enlace privado. Comprueba las evidencias firmadas de consentimiento y de alta, consulta la lista GetResponse y conserva la unicidad del cupón de bienvenida mediante la restricción existente. La ventana se configura con `REFERRAL_PHASE_ONE_START` y `REFERRAL_WELCOME_START`. `REFERRAL_PHASE_ONE_CLAIMS_ENABLED` permanece apagado. La prueba local cubre bandera apagada, credencial inválida, contacto aún sin confirmar y dos solicitudes simultáneas que conceden un solo cupón. Queda pendiente su prueba conectada antes de cualquier activación.

### Verificación de entrega y de los intentos de pago

El buzón administrativo contiene el aviso de nuevo pedido y la confirmación al comprador del pedido Sandbox 23, ambos con la referencia `cadcadfd-55fc-4b7f-82fb-a56546b2a139` y recibidos el 10/12/2026 a las 03:34 de Mallorca. Stripe Workbench vincula al mismo PaymentIntent `payment_intent.payment_failed`, `charge.failed`, `payment_intent.succeeded` y `checkout.session.completed`. D1 conserva una entrega al receptor, sin error. Esta comprobación de lectura no repitió la compra.

### Condiciones definitivas y evidencia reutilizable

Las tarifas autorizadas para nuevas operaciones son 58 € hasta el 31/12/2026 inclusive y 70 € desde el 01/01/2027, hora de Mallorca, con IVA incluido. El envío es 10,40 € por set y la recogida en Sa Pobla es gratuita. Corresponden un cupón de bienvenida de 7 € y hasta dos recompensas de 7 € por recomendaciones confirmadas, con máximo aplicable de 21 € por set. El checkout público de Fase 1 sigue cerrado y su endpoint devuelve el catálogo histórico. Ese endpoint no habilita ventas y no es una fuente válida para preparar el lanzamiento de Fase 2.

D1 Sandbox acredita un cupón de bienvenida de 7 € y una aceptación de Resend por cada idioma CA, ES y EN. Registra dos pedidos pagados con 7 € de descuento y tres sesiones caducadas sin reservas pendientes. Queda por cotejar la entrega de las bienvenidas, sus enlaces y la baja en los proveedores y por probar el canje de 14 € y 21 € en Checkout conectado. Los eventos de reembolso no están integrados todavía en el webhook que actualiza D1 y CIM Production. Pasaron 16 comprobaciones enfocadas sobre importes, acumulación, reclamación y conciliación. No se repitió la compra del pedido 23.

### Reembolsos de Stripe

La migración `0018_cajita_refunds.sql` es aditiva. El webhook de Sandbox debe incluir `refund.created` y `refund.updated` además de los dos eventos de Checkout. El webhook utiliza los datos de la devolución confirmada en el evento firmado. El conciliador coteja el modo, la referencia y el total con el PaymentIntent en Stripe antes de vincularla al pedido. Registra el importe original, devuelto y neto en la vista `cajita_order_economics`. El receptor conserva cada devolución por identificador Stripe y rechaza importes que superen el cobro. Conserva el historial de preparación y bloquea avances tras la devolución total. Una devolución parcial requiere comprobar qué artículos siguen pendientes.

Los cupones canjeados se conservan asociados al pago original. Propuesta para una decisión posterior: permitir reposición manual tras devolución total confirmada, una sola vez por pedido, con autorización y auditoría. En devoluciones parciales se mantiene el canje y se revisa el descuento asignado a las unidades devueltas. Reponer automáticamente en cada devolución permitiría repetir una promoción o recuperar un cupón con parte del pedido todavía entregada.

La integración señala la revisión fiscal y conserva facturas, borradores y numeración. El equipo usa el circuito existente de rectificativas desde la factura original cuando corresponda. Ningún webhook genera una factura ni reserva un número. Verificar el borrador y sus importes en Sandbox con la emisión desactivada.

Pruebas locales actualizadas: 278 web y 9 del receptor de pedidos. Incluyen dos devoluciones sucesivas que suman el total, repetición, intento por encima del cobro, fallo temporal del receptor y conservación del borrador y de la numeración.

Despliegue de reembolsos en Sandbox: Pages `8b6b7ed` (`6cc1d277`) y Render `b49e3e2`. Se verificó una copia nueva de D1 con SHA-256 `d66f01f65f02a43e43269912a1989ec3cb3eb137ab5c5c3ea715ed9c9071ff75` y se aplicó `0018` únicamente a `cim-referrals-test`. El webhook de Stripe Sandbox ya recibe los dos eventos de reembolso. Los pedidos de prueba 22 y 17 tienen un pago de 51 € con cupón de 7 € y permiten probar la devolución sin repetir la compra 23. La ejecución conectada de los reembolsos todavía está pendiente.

La consulta GET de la cuenta real devolvió `charges_enabled=true`, `payouts_enabled=true`, `card_payments=active` y `transfers=active`. Las listas de requisitos actuales, vencidos y pendientes de verificación están vacías, y no hay motivo de desactivación. El checkout público continúa cerrado y sigue sirviendo el catálogo de Fase 1 hasta el despliegue autorizado de Fase 2.

### Reembolso conectado del pedido Sandbox 22

Pages Sandbox quedó en `c4377c4` (`e81e1f77`). El objeto Refund no incluye necesariamente `livemode`; se usa el modo del evento firmado y se contrasta con el PaymentIntent. Se reenviaron los eventos ya confirmados desde Stripe Workbench. D1 y Render Sandbox coinciden en 51 € cobrados originalmente, dos reembolsos únicos de 10 € y 41 €, y 0 € netos. El reenvío extra no duplicó filas. El cupón de 7 € sigue canjeado y el pedido tiene cero facturas. La regla de la ficha señala revisión fiscal y bloquea la preparación tras el reembolso total. El reinicio inmediato al recibir el webhook quedó comprobado. El acceso CLI al Worker de conciliación periódica Sandbox devolvió «No access to the specified resource» y sigue pendiente confirmar su ejecución programada.

Se localizaron las tres bienvenidas en Gmail, una por idioma, y se cotejaron los enlaces del mensaje recibido. Compra y recomendaciones apuntan a Sandbox con acceso privado e idioma correcto y las muestras abren la ruta de Sandbox en el mismo idioma. La baja apunta a administración por correo. Quedan pendientes la prueba funcional de enlaces, la tramitación de la baja y los canjes de 14 € y 21 €, además de la reclamación conectada y la configuración del receptor y conciliador real.

### Reenvío de compra y ejecución programada

Se reenvió desde Workbench el evento `checkout.session.completed` original del pedido Sandbox 23. Después del reenvío D1 conserva una fila pagada vinculada al pedido 23, un único intento de entrega al receptor y las dos aceptaciones originales de correo con sus mismas marcas de tiempo. No hubo cargo nuevo.

El panel de Cloudflare permitió abrir el Worker `cim-cajita-production-test` pese a la negativa de la credencial de Wrangler a consultar o desplegar el servicio. Se comprobó el disparador `*/5 * * * *` y la vista de Observability mostró 12 ejecuciones correctas y 0 errores. Queda una prueba controlada con una operación pendiente para acreditar específicamente su recuperación por el cron.

GetResponse mostró la pantalla de autenticación. La baja conectada debe tramitarse solo sobre un contacto controlado de la lista de pruebas, comprobando la exclusión en GetResponse y conservando la lista oficial sin cambios.


### Baja automática de la newsletter

La bienvenida nueva incluye un enlace personal a `/baja/` con el idioma del consentimiento y una credencial propia en el fragmento. Abrir la página no tramita la baja. El formulario envía la confirmación expresa al mismo origen. D1 guarda la huella de la credencial y bloquea los envíos promocionales de la web desde el momento en que registra la solicitud. Se preservan los pedidos, cupones, datos históricos y avisos transaccionales de compra.

La sincronización comprueba la lista exacta de GetResponse, retira el contacto y vuelve a comprobar su ausencia. Registra la exclusión en los contactos de Resend para futuros envíos de tipo Broadcast. Los reintentos reutilizan el conciliador de referencias y la baja permanece registrada mientras uno de los proveedores no confirma. Un alta repetida desde el formulario actual no reactiva a una persona dada de baja. La reactivación exige un consentimiento nuevo y doble opt-in antes de retirar la exclusión.

En Sandbox se aplicó la migración aditiva `0019_newsletter_unsubscriptions.sql` y se activó `NEWSLETTER_AUTO_UNSUBSCRIBE` en Pages `917528fc`. La restauración previa de D1 y el ensayo de la migración pasaron `integrity_check`. Se conservaron 14 titulares, 17 cupones, 18 consentimientos y 33 pedidos. La copia privada tiene SHA-256 `c5c73a6a82f281ce02d19462381e9453ad6235a24b3a890c6ff842a834836019`. Pasaron las 278 pruebas web, incluida la confirmación explícita, el rechazo de credenciales erróneas, la retirada en la lista correcta, el reintento de Resend y la conservación de cupones. Los proveedores fueron simulados en estas pruebas.

Queda pendiente en Sandbox recibir una bienvenida nueva en un buzón controlado, abrir el enlace y confirmar que solo la acción expresa tramita la baja. Cotejar después la ausencia del contacto en GetResponse, la exclusión en Resend, el estado sincronizado en D1 y la exclusión en una selección de destinatarios sin enviar campañas. La sesión privada del navegador rechazó las credenciales guardadas. Se debe comprobar también que el secreto de Sandbox permite editar contactos de Resend. Si la clave de envío carece de ese permiso, configurar `RESEND_CONTACTS_API_KEY` en el gestor de secretos de Sandbox con acceso a los contactos de prueba.

Producción permanece en la Fase 1. Antes de activar la baja allí se requiere la migración, la comprobación conectada y la autorización de lanzamiento. Tras registrar bajas, cualquier reversión debe preservar la tabla y los controles de exclusión.
### Consentimiento renovado y comprobación de lanzamiento

Pages Sandbox `01eb203e` y la migración aditiva `0020_newsletter_reconsent.sql` incorporan la nueva alta con consentimiento explícito. D1 conserva el consentimiento histórico y su baja. Un alta nueva registra evidencias separadas y el conciliador comprueba el recibo firmado y un contacto activo creado después de la baja en la lista correspondiente. Solo entonces levanta la exclusión de Resend. Este flujo conserva el titular y su cupón y evita volver a encolar la bienvenida. La copia de D1 y el ensayo de la migración pasaron `integrity_check`. Pasaron las 278 pruebas web. El recorrido de reactivación está comprobado con proveedores simulados.

La sesión de GetResponse se veía autenticada, pero la pestaña privada de Pages continuó mostrando un error de autenticación. La prueba conectada de baja y nueva alta sigue pendiente. D1 Sandbox devuelve cero bajas, cero reactivaciones y ningún pedido con 1.400 o 2.100 céntimos de descuento. La recepción previa de las tres bienvenidas sigue acreditada. Queda por abrir los enlaces de esos correos, validar la reclamación de Fase 1 y comprobar que el cron recupera una operación pendiente sin invocación manual.

La API pública de checkout de Fase 1 devolvió `available:false`, `test:false` y el catálogo anterior. La lista de secretos cifrados de Pages real incluye Stripe, pero no `CAJITA_PRODUCTION_SECRET` ni `CAJITA_SYNC_CRON_SECRET`. La coordinación de los secretos con Render y el Worker real queda pendiente. No se modificó producción.

### Verificaciones conectadas y secretos preparados el 10/12/2026

El acceso autenticado volvió a funcionar en Pages Sandbox sin cambiar HTTP Basic ni las credenciales de acceso. El despliegue `ed08b2af` añadió un alias controlado del buzón de pruebas. Los tres enlaces de recomendaciones abrieron sus paneles privados en el idioma esperado. Las tres rutas de compra cargaron en su idioma y los tres enlaces de muestras abrieron el diálogo correspondiente.

GetResponse confirmó el alta con doble opt-in en `cim_studio_referral_test`. El conciliador generó la bienvenida en mallorquín y el buzón recibió el enlace firmado de baja. Abrirlo presentó la confirmación. Pulsarla registró la baja en D1 a las 07:41 de Mallorca y el alias dejó de figurar en la lista de prueba. La aplicación quedó a la espera de confirmar Resend. Los dos secretos API visibles en el equipo tienen permiso de envío y ninguno tiene permiso de contactos. Hace falta la credencial `RESEND_CONTACTS_API_KEY` en Pages Sandbox para cerrar la exclusión y comprobar el nuevo doble opt-in sin cupón duplicado.

Para el servicio real se guardó `CIM_WEB_ORDERS_SECRET` en Render mediante Save only. Pages guardó `CAJITA_PRODUCTION_SECRET` con el mismo valor y un `CAJITA_SYNC_CRON_SECRET` independiente. Render conserva el despliegue `8c539fa` y la API pública sigue devolviendo `available:false`. Wrangler no tiene acceso al recurso Workers requerido para provisionar `cim-cajita-production`. Queda pendiente instalar allí la credencial de cron y comprobar la ruta autenticada después del despliegue autorizado. El receptor, cron real y cobros reales siguen sin activarse.

Sin invocación manual, el conciliador de referencias volvió a intentar la baja a las 07:45:42 de Mallorca. D1 conserva una única solicitud y sigue esperando la confirmación de Resend. El enlace de compra de esa bienvenida conservó el cupón de 7 € y mostró 51 € con recogida y Stripe en modo de prueba. En D1 hay dos titulares con un cupón de 7 € sin canjear cada uno. Los canjes de 14 € y 21 € requieren generar más recompensas de prueba. La reclamación conectada de Fase 1 sigue pendiente.

### Verificación de reintentos y permisos pendientes

El ensayo conectado histórico del pedido Sandbox #6 queda corroborado en D1 y en el registro de CIM Production. El primer intento a las 13:29 de Mallorca obtuvo 503 durante la suspensión del receptor. El tercer intento programado a las 13:35:44 entregó el pedido, sin reenviar el webhook. Fue un ensayo con la tarifa anterior. Los pedidos Sandbox #19, #20 y #21 ya tienen identificador de Render y aviso interno aceptado. Quedan pendientes sus confirmaciones al comprador. No se repitieron cobros ni se alteró la cola.

Pages real muestra `CAJITA_PRODUCTION_SECRET` y `CAJITA_SYNC_CRON_SECRET` cifrados. Render guardó `CIM_WEB_ORDERS_SECRET` sin despliegue. Queda por comprobar el enlace con el Worker real. Cloudflare distingue el permiso de administración del producto Workers para crear el recurso del rol Editor sobre un Worker existente. Una vez creado el recurso se puede limitar el acceso a ese Worker. No hacen falta permisos DNS, de rutas, de zonas o D1 para preparar este Worker sin ruta pública y con cron desactivado.

La sesión de Resend solo ofrece el equipo `cimstudio`. La API permite Sending access o Full access. La edición de contactos requiere Full access y debe quedar limitada a un equipo aislado de Sandbox antes de emitir la clave. Cuando se habilite una credencial separada se guardará únicamente como `RESEND_CONTACTS_API_KEY` en Pages Sandbox. La preparación equivalente en producción queda documentada sin emitir una clave real ni tramitar bajas reales. El checkout real sigue devolviendo `available:false`.

### Conciliador real preparado y mantenido inactivo

Se desplegó el código del conciliador en `cim-cajita-production` desde el panel, sin emitir un token. El panel del Worker y la lista de secretos de Pages real confirman que `CAJITA_SYNC_CRON_SECRET` está guardado como secreto. La titular de la cuenta configuró el mismo valor en ambos servicios. Cloudflare no revela los valores para cotejarlos. La verificación operativa queda para la llamada autenticada tras el despliegue autorizado, antes de abrir checkout.

El Worker sigue sin disparador. Pages real permanece en el commit `27b3936`, despliegue `1514f02a`. El POST sin credenciales a la ruta de conciliación devolvió 405 en Fase 1 y la API de checkout devolvió `available:false`. En el corte autorizado, desplegar primero el receptor y luego Pages con los cobros desactivados. Verificar los enlaces autenticados y el estado de la cola antes de activar el cron o abrir checkout.

### Reintento de confirmaciones de los pedidos 19, 20 y 21

Render Sandbox vincula los tres pedidos a alias controlados del buzón de pruebas. Se añadieron exclusivamente esos destinatarios al filtro de Pages Sandbox en el despliegue `8ceb5b37` y se adelantó el reintento de las tres confirmaciones pendientes. D1 registra ambos avisos aceptados en cada pedido y ningún error. Gmail confirma la llegada de los tres correos de comprador a las 09:10 de Mallorca. Se conservaron los identificadores de pedido, los cobros y los avisos internos originales.

Se confirmaron por doble opt-in tres nuevas recomendaciones profesionales en la lista de Sandbox. Se repartieron entre dos titulares con un cupón de 7 € cada uno para probar los saldos de 14 € y 21 €. Las tres altas quedan pendientes de conciliación antes de los canjes. La preparación de producción permanece cerrada salvo su verificación funcional durante el despliegue autorizado.

### Canjes conectados y reclamación individual completados

El conciliador de Sandbox confirmó las tres altas de prueba a las 09:15:44 de Mallorca y dejó disponibles los saldos de 14 € y 21 € en dos titulares distintos. Stripe Sandbox completó dos pagos por recogida. D1 registró el pedido único #24 de Render por 44 € con dos cupones canjeados y el #25 por 37 € con tres. Ambos figuran pagados, entregados al receptor y con las dos notificaciones aceptadas. Gmail acredita las confirmaciones de los dos compradores. El aviso del #24 se recuperó al incluir su alias exacto entre los destinatarios permitidos en Sandbox.

Para la reclamación de Fase 1 se registró un alias de ensayo con consentimiento y doble opt-in mientras la concesión automática estaba pausada en Sandbox. El panel privado empezó sin cupones, la solicitud individual concedió uno de 7 € y repetirla conservó uno solo. D1 confirma el importe y la unicidad. El despliegue Sandbox `7ecb8485` restauró la fecha habitual de bienvenida y desactivó la ventana temporal de reclamación.

Queda pendiente la exclusión y reactivación conectadas en un equipo aislado de Resend. Con ese resultado puede solicitarse la autorización del despliegue coordinado. El orden acordado es desplegar Render y Pages con checkout cerrado, cotejar autenticación y secretos compartidos, activar y comprobar el cron, solicitar autorización para abrir checkout, realizar la primera compra real controlada con autorización, verificar el circuito y solicitar la autorización para difundir la campaña.

### Consentimiento comercial con las credenciales existentes

El candidato de Sandbox `b25af091` utiliza la baja registrada en D1 y el estado del contacto en GetResponse. El conciliador retira el contacto de la lista correspondiente y comprueba su ausencia. La web vuelve a consultar GetResponse y comprueba D1 inmediatamente antes de cada aviso comercial automático de bienvenida o recompensas. Si el contacto no está activo, sigue de baja o la comprobación falla, el aviso se queda en cola. Los correos necesarios del pedido siguen su circuito transaccional.

Resend queda como transportista mediante la clave de solo envío. En el equipo actual, el panel muestra cero Broadcasts y cero Automations. Para la campaña masiva, seleccionar los destinatarios desde los segmentos activos de GetResponse. Cualquier futuro envío directo desde Broadcasts, listas importadas u otro circuito necesitará aplicar las mismas exclusiones antes de enviar, ya que el control de la web solo actúa en los envíos que procesa la web.

La baja histórica de prueba se sincronizó y dos avisos comerciales quedaron retenidos. El formulario registró un consentimiento nuevo y GetResponse devolvió 202. Antes del doble opt-in D1 seguía mostrando la baja y un solo cupón de bienvenida. GetResponse confirmó después la nueva alta en la lista de Sandbox. Se abrió por error la baja de otro alias de ensayo del mismo hilo agrupado de Gmail y se corrigió con un nuevo consentimiento y doble opt-in en la lista de pruebas. Ningún contacto real se modificó. La suite web pasó 278 pruebas. No se contrató un plan, no se creó otro equipo y no se amplió la clave de Resend.

El conciliador de Sandbox confirmó ambos consentimientos nuevos a las 10:25 de Mallorca. Cada contacto conservó exactamente un cupón y una bienvenida registrada. El candidato final `e3434e40` también conserva el acuse de muestras como correo transaccional, omitiendo la invitación a la newsletter cuando se activa la comprobación de consentimiento, y evita avisos por cupones ya utilizados. Pasaron 279 pruebas web. Antes de activar la bienvenida comercial en producción, configurar `NEWSLETTER_AUTO_UNSUBSCRIBE=true` y comprobar que las migraciones 0019 y 0020 estén aplicadas. El checkout real sigue cerrado. Queda pendiente la autorización del despliegue coordinado con el checkout cerrado.
