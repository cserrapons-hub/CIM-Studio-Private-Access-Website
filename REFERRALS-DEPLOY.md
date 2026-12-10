# Despliegue de recomendaciones y cajita

## Condiciones comerciales

| Concepto | Condición definitiva autorizada |
| --- | --- |
| Set hasta el 31 de diciembre de 2026 inclusive, hora de Mallorca | 58 € IVA incluido |
| Set desde el 1 de enero de 2027 | 70 € IVA incluido |
| Recogida en el taller de Sa Pobla | Gratuita |
| Envío a Mallorca, resto de Baleares y Península | 10,40 € IVA incluido por set (1.040 céntimos) |
| Otros destinos | Envío excluido a Canarias, Ceuta, Melilla y fuera de España |
| Cupones | Un cupón personal de bienvenida de 7 € y hasta dos cupones adicionales de 7 € por recomendaciones confirmadas. Hasta tres cupones y 21 € por set, aplicados al producto antes del transporte. Los cupones históricos conservan su importe y estado. |

El cliente ve el precio del producto, descuento, subtotal, transporte y total con IVA antes de continuar a Stripe. Hasta el 31 de diciembre de 2026, un set con tres cupones de 7 € y envío cuesta 58 € − 21 € + 10,40 € = **47,40 €**.

El servidor calcula el total, rechaza totales desactualizados y valida el destino por país y prefijo postal antes de abrir Checkout. La dirección validada se envía a Stripe en el PaymentIntent, con el transporte como línea separada. Para preparar el envío se usa esa dirección del PaymentIntent. D1 conserva una huella de la dirección vinculada al pedido para los reintentos.

Las sesiones Stripe ya abiertas conservan el importe guardado en D1 hasta que caducan. Aplica la migración `migrations/0013_cajita_commercial_amounts.sql` antes de desplegar código. Conserva los valores históricos de 500 céntimos y no recalcula pedidos anteriores.

El candidato de Fase 2 centraliza la tarifa en `server/cajita-pricing.js`. Recomienda y Cajita leen la oferta de `/api/cajita/checkout`. En lanzamiento el total de recogida es 58 €, 51 €, 44 € o 37 € con cero, uno, dos o tres cupones nuevos. El checkout real sigue cerrado hasta la autorización de lanzamiento.

## Cloudflare y proveedores

La bienvenida trilingüe de la PR #32 se habilita exclusivamente en el Sandbox
aislado mediante `REFERRAL_WELCOME_START`, con fecha ISO UTC fijada antes de
crear las altas de prueba. Mantén ese valor estable mientras haya entregas
pendientes. La fecha excluye altas anteriores y el mismo registro de entrega
protege el cupón personal contra reintentos. Los correos de recompensa al
recomendador siguen su recorrido habitual.

El flujo activo de GetResponse en producción es «CIM Studio | Bienvenida nuevos
suscriptores», asociado a `cim_studio_newsletter`. Antes de una futura
publicación, coordina el corte de ese flujo con la activación del envío de
Resend y verifica la cola de confirmaciones pendientes. Conserva el flujo y
la plantilla para poder recuperarlos. La lista y el doble opt-in no forman
parte del corte. La baja incluida en la carta de Resend es una solicitud por
correo al buzón administrativo. Valida su gestión antes de publicar.

Obtén el `customFieldId` de `idioma` con `GET /v3/custom-fields`. El valor
verificado es `nZYPYW`; la ruta del editor de GetResponse muestra otro
identificador que la API de contactos rechazó con HTTP 400 y código 1000.
El corte de Sandbox conserva el doble opt-in de `cim_studio_referral_test`.
Un HTTP 202 registra una solicitud y la conciliación espera la aparición del
contacto confirmado en la lista antes de emitir el cupón personal.

La emisión concede un cupón personal de 7 € y hasta dos recompensas de
7 € por recomendación. Las recompensas emitidas cuentan para el límite
aunque ya estén canjeadas. El canje admite hasta tres cupones válidos por
caja y conserva el valor y estado de los cupones históricos.

1. Usa un proyecto Pages de prueba dedicado con un origen estable `https://<proyecto>.pages.dev` y su propia D1 vinculada como `FORMS_DB`. Conserva las vinculaciones de `cim-studio-editorial-preview` y de producción. En D1 de prueba, aplica el esquema de formularios y newsletter y después `referrals-migration.sql`, que se puede volver a aplicar para añadir la tabla de destinos de envío. Pages usa `sh scripts/build-preview.sh` con salida `public`.
2. En GetResponse crea la lista de prueba `cim_studio_referral_test`, con doble opt-in para la API y sin campañas comerciales. Guarda su ID como `GETRESPONSE_CAMPAIGN_ID`. En Pages fija `REFERRALS_TEST_MODE=true`, `CONTROLLED_TEST_MODE=true` y el mismo origen exacto en `CONTROLLED_TEST_ORIGIN`, `NEWSLETTER_ORIGIN` y `CAJITA_TEST_ORIGIN`. Guarda `CONTROLLED_TEST_USER` y `CONTROLLED_TEST_PASSWORD` (32 caracteres como mínimo), y `REFERRALS_TEST_EMAILS` con 2 a 10 buzones de prueba separados por comas. Configura los controles habituales de newsletter, un widget Turnstile para ese host y un remitente verificado en Resend. Conserva los ajustes de la lista, Turnstile y formularios de producción.
3. Para el entorno de prueba, despliega `config/referral-cron.test.jsonc`. El Worker llama al endpoint `/api/referrals/reconcile-test` de Pages. Guarda el mismo `REFERRALS_TEST_CRON_SECRET` como secreto en ambos servicios y activa `REFERRALS_ENABLED=true` y `REFERRALS_AUTOMATION_ENABLED=true` en Pages. Verifica en Cloudflare que el Worker tenga configurado el disparador `*/5 * * * *` y comprueba en D1 que una recomendación pendiente se procesa. Para producción, copia `config/referral-cron.wrangler.jsonc.example` a un archivo local y guarda el mismo `REFERRALS_CRON_SECRET` como secreto en Pages y el Worker. El Worker solo llama a `https://cimstudio.es/api/referrals/reconcile`. Pages mantiene la vinculación D1 y las credenciales de correo y GetResponse existentes. Tras aplicar la migración, activa `REFERRALS_ENABLED=true` y `REFERRALS_AUTOMATION_ENABLED=true` en Pages.
4. En el sandbox de Stripe, configura el webhook `/api/webhooks/stripe` para `checkout.session.completed` y `checkout.session.expired`. Guarda `STRIPE_SECRET_KEY` de prueba y `STRIPE_WEBHOOK_SECRET` en Pages y activa `CAJITA_TEST_ENABLED=true`. El webhook de Stripe comprueba su propia firma para funcionar sin la contraseña del navegador. El canje requiere coincidencia de sesión, importe y moneda. Un cupón reservado se libera cuando Stripe confirma la expiración.
5. En una ejecución controlada, comprueba mensaje de enlace personal, ambas formas de atribución, confirmación en GetResponse, correo para las dos partes, saldo del panel, redirección y compra con Stripe de prueba, canje y expiración. Comprueba recogida, envíos a Baleares y Península y rechazo de destinos excluidos. Confirma los tres formularios existentes. La simulación en Node verifica el código y SQL. La configuración remota, los proveedores y la entrega de correo requieren la prueba conectada.
6. En producción, aplica la migración y despliega las rutas y el Worker con la D1 correspondiente. Habilita Checkout real con `CAJITA_LIVE_ENABLED=true` y `CAJITA_LIVE_VERIFIED=true` únicamente tras verificar lo anterior y almacenar la clave y el secreto live. Mantén activo el webhook de producción si es necesario pausar nuevas compras, para poder liquidar las sesiones ya emitidas. Confirma el destino de pedidos de Stripe para que CIM Studio pueda preparar recogidas y envíos.

Los enlaces de acceso al panel duran siete días. Los cupones se asocian al correo autenticado. La conciliación periódica conserva pendientes cuando falla la verificación y la cola de correo registra la aceptación de Resend. Si una creación de Checkout queda indeterminada, reintenta con el mismo identificador. Antes de liberar una reserva sin webhook, verifica en Stripe el estado de la sesión asociada.

El endpoint de compra fija la versión de API de Stripe y limita Checkout a tarjeta con `allowed_payment_method_types`. Si configuras el cron desde el panel de Cloudflare, pulsa **Save** después de **Add** y recarga la página para comprobar que la expresión quedó guardada. Cuando se propague, verifica el resultado de la ejecución en Observability y el estado de la recomendación en D1.

## Gestión de pedidos

Aplica de nuevo `referrals-migration.sql` para crear `cajita_order_mail` en pruebas y producción. Configura `CAJITA_ORDER_EMAILS_ENABLED=true` después de la migración. En Sandbox usa el proyecto privado y los buzones de la lista permitida, que debe incluir `pedidos@cimstudio.es`. En producción verifica el aviso a Pedidos y la confirmación al cliente, además de la firma y del estado del pedido.

D1 liquida el pedido y sus cupones en la misma operación. Si falla un correo, Stripe puede reenviar el evento de pago. Cada destinatario tiene una marca de aceptación en D1 y una clave de idempotencia en Resend. La devolución de cupones reservados requiere que Stripe confirme la caducidad. Un intento de pago rechazado puede reintentarse en la misma sesión. No prepara el pedido, no envía correos y no consume el cupón.

El aviso administrativo incluye la referencia de D1 y la sesión de Checkout. Desde esa sesión consulta el cliente y el pago asociado en Stripe. El pago contiene los datos de envío y los metadatos de referencia, modalidad de entrega y número de cupones. El envío del correo y su entrega al buzón son comprobaciones distintas.

El vídeo se incorporará en `recomienda` cuando esté disponible el material definitivo.

### Evidencia de la fase final

- Con la tarifa anterior, Stripe Sandbox rechazó la tarjeta de prueba y D1 mantuvo el pedido abierto sin correos. El reintento en la misma sesión liquidó 55,40 € (40 € de producto y 15,40 € de transporte) e inscribió dos aceptaciones. Resend marcó como entregados el aviso a Pedidos y la confirmación al cliente de prueba.
- Con la tarifa anterior, a 390 píxeles, el desglose de envío de la cajita mostró 55,40 € sin desplazamiento horizontal. En escritorio se completó el pago en Stripe Sandbox.
- La regresión local cubre expiración firmada, liberación de la reserva, deduplicación de cupones y recuperación de un fallo parcial de Resend sin repetir el correo aceptado.
## Enlace personal y panel privado

- En Sandbox, añade buzones temporales con `REFERRALS_TEST_EXTRA_EMAILS` sin sustituir el secreto `REFERRALS_TEST_EMAILS`. El conjunto combinado conserva el límite de diez buzones. Confirma que el enlace del recomendador y los enlaces de ambos avisos apuntan a `cim-referrals-test.pages.dev` antes de validar sus textos.

- La vista general de `/recomienda/` contiene el formulario para pedir el enlace personal. Resend envía en texto plano la URL para compartir (`?r=…`). El enlace público no concede acceso al panel privado.
- El enlace «Consultar mis recomendaciones y descuentos» permite pedir un correo separado con acceso privado (`#acceso=…`). Los enlaces privados ya emitidos conservan su vencimiento original.
- La visita con `?r=…` muestra el formulario de suscripción y el pie de página. Con el segundo campo vacío se usa el código del enlace. Si el visitante escribe expresamente un correo de recomendador, se atribuye por ese correo. La atribución se registra como pendiente hasta la confirmación en GetResponse.
- La página `/recomienda/confirmacion/` se abre cuando GetResponse acepta una solicitud nueva, se registra una atribución válida y la automatización de cupones está habilitada. El navegador guarda durante 15 minutos un indicador local de esa navegación, sin datos personales. El acceso directo muestra instrucciones genéricas. El doble opt-in y la conciliación siguen siendo necesarios para emitir los dos cupones.
- El aviso «Ya tienes [saldo disponible] € de descuento en CIM Studio» enlaza al panel y a la cajita con acceso asociado al destinatario. Ambos enlaces duran siete días. Si caducan, pide un nuevo acceso con el mismo correo desde «Consultar mis recomendaciones y descuentos». No reenvíes los enlaces privados: quien los tenga puede acceder al saldo del destinatario mientras estén vigentes.
- En el panel se muestran descuentos disponibles y utilizados. Una reserva activa queda fuera de ambas cifras hasta que Stripe confirme el pago o la caducidad. La cajita selecciona inicialmente hasta tres descuentos disponibles para el acceso recibido y conserva el selector para ajustar la cantidad. Los avisos de descuento ya enviados conservan su contenido original.
- Comprueba en Resend que el dominio remitente tiene desactivado el seguimiento de aperturas y clics antes de usar estos enlaces privados. Verifica la plantilla con los dos destinatarios en el Sandbox aislado. En su Checkout, prueba un rechazo de tarjeta, reintenta la misma sesión y comprueba las confirmaciones. Para comprobar la devolución, expira otra sesión de prueba y espera su webhook.
- Aplica la actualización aditiva de `referrals-migration.sql` antes de desplegar esta versión en cada D1. La tabla `referral_coupon_state` conserva la primera cifra de saldo enviada por cupón para que Resend reciba el mismo contenido en cada reintento. Los cupones anteriores conservan su validez. El saldo excluye los utilizados, los reservados y los que tienen una caducidad registrada y ya vencida.

## Caché de la landing

Antes del versionado, el HTML de Recomienda se revalidaba, pero sus hojas de estilo y scripts se publicaban siempre en las mismas URL. Cloudflare entregaba esos recursos con `Cache-Control: public, max-age=14400, must-revalidate`. Una copia fresca podía reutilizarse durante cuatro horas, incluso al visitar el HTML con otra combinación de UTM, porque los recursos seguían teniendo las mismas URL. La página podía combinar HTML actualizado con estilos de una publicación anterior.

La inspección del 30/11/2026 encontró HTML actual con `CF-Cache-Status: DYNAMIC` tanto en la URL limpia como en `?utm_source=chatgpt.com`, y recursos antiguos por nombre con revalidación en el CDN. Chromium reutilizó los cinco recursos por sus URL sin huella en la recarga de ambas variantes y el perfil de prueba no registró ningún service worker. No se dispone de una traza de red del Chrome de la captura para identificar exactamente qué respuestas conservó.

Cada build genera nombres con huella SHA-256 para el CSS y JavaScript de la landing, y mantiene las URL de fuentes con su huella original. Las URL con huella pueden almacenarse de forma inmutable durante un año. El HTML público se revalida en cada navegación y el enlace privado conserva `no-store`. Mantén la caché habilitada al validar una recarga desde un perfil que ya visitó el sitio. Comprueba las URL de los recursos, sus cabeceras y el diseño efectivo con y sin UTM. Purga únicamente la caché del HTML afectado si Cloudflare sigue devolviendo una publicación anterior.

## Diagnóstico de Turnstile en Recomienda

- En la reproducción del 30/11/2026, el JavaScript versionado tardó 208–252 ms, la configuración 76–111 ms y la descarga de la API de Turnstile 628–742 ms. En Chromium automatizado, la espera por el token superó los 20 s sin ningún POST a CIM Studio. En el navegador interactivo, el widget sí obtuvo un token. Este bloqueo precede a la validación de servidor, GetResponse y la redirección.
- Mide las descargas por separado en Network y usa las marcas locales `cim-turnstile-wait` y `cim-turnstile-token` para distinguir la espera del proveedor. No guardes el contenido del token en el diagnóstico.
- La carga de configuración y de la API tiene un límite de ocho segundos por intento. Después de renderizar el widget se ofrece un reintento a los quince segundos. El widget puede completar su intento y sus reintentos automáticos hasta el límite de cuarenta y cinco segundos. Al alcanzar ese límite, se retira el widget y se puede iniciar otro intento en el formulario. Los botones de envío requieren un token también después de un fallo. Mantén las comprobaciones de servidor y valida los fallos de red, los tiempos agotados y la recuperación antes de publicar.
