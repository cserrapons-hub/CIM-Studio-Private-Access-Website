# Publicación de CiM Studio · Fase 1

La revisión editorial está en la PR web #32 y desplegada en el Sandbox canónico https://cim-referrals-test.pages.dev/. El despliegue editorial es 9ce2e870, commit 8ca5f59. El proyecto de producción es cim-studio-private-access-website. Su revisión activa comprobada es 4619971, despliegue 4bbd23f6-cd1c-4a03-a8bd-29b763081477.

## Separación de la campaña

Preparar el candidato desde la revisión activa de producción. Incorporar la portada, su galería, idiomas, recursos y textos legales revisados, y los cambios de formularios e idioma que sean imprescindibles. Comparar el build y las funciones compiladas contra 4619971. Conservar las rutas y los manejadores comerciales ya desplegados, incluidos los enlaces privados y la consulta de cupones históricos. Mantener el candidato sin enlaces públicos a la nueva campaña, sin imágenes provisionales de venta y sin cambios de configuración en Stripe ni en el receptor de pedidos. No integrar toda la PR #32 para esta fase. El nuevo correo de Resend con cupón y la sustitución de la bienvenida de GetResponse corresponden al lanzamiento comercial.

La portada de Sandbox documenta qué imágenes son diseños conceptuales. Las ilustraciones provisionales del set están confinadas a la página de venta de Sandbox. Verificar los recursos y enlaces del candidato antes de solicitar autorización.

## Comprobaciones pendientes

- El Sandbox editorial permite revisar la portada y muestra la solicitud de muestras como no disponible. Validar en un entorno autorizado con destinatarios controlados, almacenamiento separado y Resend, en ca, es y en. Comprobar la recepción interna y la confirmación al solicitante, consentimiento, Turnstile, campos erróneos y reintentos sin duplicados.
- Confirmar una baja en la lista de pruebas y comprobar el estado de exclusión antes de cualquier envío posterior en los tres idiomas. Conservar la evidencia de baja y evitar probar con contactos históricos.
- Verificar en lectura el identificador real del campo idioma y los segmentos de la lista productiva cim_studio_newsletter. Tras autorización, exportar la lista con identificadores, idioma y estado antes de modificarla. Segmentar con los valores ca, es y en. Asignar es únicamente a contactos históricos sin valor. Conservar consentimientos, bajas e idiomas ya elegidos y dejar la automatización vigente en funcionamiento.
- Inventariar las bases y sus migraciones comparando la revisión activa con el candidato. Hacer exportaciones protegidas y comprobar su integridad antes de cualquier escritura. Probar primero las migraciones estrictamente necesarias en una base aislada. Verificar redirección al dominio principal, formularios, doble opt-in, legales, caché y que un checkout real sigue indisponible.
- Solicitar una única autorización para publicar y modificar la configuración de GetResponse cuando se hayan cerrado estas comprobaciones.

## Reversión

Conservar la revisión de producción 4619971 como punto de retorno. Si falla la portada o un formulario, restaurar ese despliegue de Pages y comprobar el dominio, las rutas privadas y los formularios. Revertir por separado únicamente las variables que se hayan cambiado. Para GetResponse, conservar un registro de los contactos y segmentos modificados. Antes de revertir un idioma, contrastar el estado actual con la exportación para respetar los cambios hechos por el suscriptor después de publicarse. Mantener las nuevas suscripciones, bajas y pedidos posteriores al respaldo.

## Candidato local verificado

El candidato de Fase 1 se generó aparte en `output/fase1-candidato`, desde el árbol de `4619971`. Conserva las páginas y los módulos comerciales de ese commit. La suscripción trilingüe conserva la atribución histórica que ya existía y omite el alta directa en la campaña nueva. Se comprobaron los hashes de ocho ficheros de compra, recomendación y Stripe frente al commit activo. Pasaron 269 pruebas del candidato, incluida la conservación del consentimiento al aplicar la migración trilingüe en una base simulada. Las migraciones candidatas son `0015_consent_languages.sql` y `careers/0004_consent_languages.sql`. No ejecutar por lote las migraciones comerciales de la rama de Sandbox.

El formulario de muestras superó 60 casos simulados en ca, es y en, con mensajes localizados, validación, Turnstile simulado, incidencias de correo y un único envío por acción. La entrega real y la baja efectiva de la lista comercial siguen pendientes. El entorno privado de registros requiere una sesión distinta y su política de prueba actual solo admite castellano e inglés. La baja de oportunidades profesionales, verificada con simulación, es un flujo independiente de la newsletter.

## Verificación conectada del 9 de diciembre de 2026

- Muestras: el entorno privado autenticado declaró habilitado el formulario, con opciones ES y EN. Los intentos con datos ficticios en ambos idiomas devolvieron un estado no confirmado. El recuento en D1 de esa fecha fue cero y la búsqueda en el buzón conectado no encontró nuevos acuses. Sin una fila nueva y sin evidencia de entrega, la recepción interna y el acuse quedan pendientes. El ensayo privado no ofrece mallorquín. La validación equivalente de ca se limita por ahora a Edge, D1 aislada y proveedores simulados, incluida la persistencia del idioma y los dos correos previstos.
- GetResponse, solo lectura: existe el campo de texto de respuesta única idioma. El panel muestra ca y dos valores adicionales. El ID real de API sigue pendiente de verificación. Solo aparecen los tres segmentos con prefijo Sandbox. La lista cim_studio_newsletter aparece como predeterminada. «CIM Studio | Bienvenida nuevos suscriptores» y «CIM Studio | Bienvenida Sandbox» figuran en borrador. El listado de autorespondedores no mostró resultados. No se verificó un envío de bienvenida activo que se pueda conservar.
- Baja: se identificó un contacto exclusivo de cim_studio_referral_test. El mensaje de doble opt-in no aportó un enlace de baja utilizable y las acciones del contacto ofrecían eliminación, que no equivale a una baja demostrada. La baja efectiva y la exclusión de un envío posterior siguen sin verificar. No se modificaron contactos.
- La revisión editorial actual está desplegada solo en cim-referrals-test, commit 5e92ca3 y despliegue 1f24a704. El candidato independiente permanece local. La autorización final de publicación queda pendiente de resolver las verificaciones conectadas.
