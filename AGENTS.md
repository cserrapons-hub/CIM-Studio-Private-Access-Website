# CIM Studio

- Continúa el trabajo desde la rama y el PR existentes. El PR #19 corresponde a `feature/recomienda-landing-2026-11-17`.
- Conserva los formularios públicos y sus controles de consentimiento, Turnstile y entrega. Ejecuta el build publicado y la regresión de formularios antes de desplegar.
- Mantén claves y credenciales en los gestores de secretos de los servicios. Evita incluirlas en Git, mensajes, registros y artefactos.
- Aplica el precio y las recompensas configurados en `server/cajita-pricing.js`, según la hora de Mallorca. Aplica hasta tres cupones por cajita, solo al producto, conservando el valor de cada cupón emitido. Añade después el transporte y muestra el desglose y total antes del pago.
- Ofrece recogida gratuita en el taller de Sa Pobla o envío a Mallorca, resto de Baleares y Península por 1.540 céntimos IVA incluido por cajita. Excluye Canarias, Ceuta, Melilla y destinos internacionales y valida la zona en el servidor antes de crear la sesión de Stripe.
- Verifica con cuentas de prueba el recorrido de recomendación, doble opt-in, emisión y entrega de cupones, compra y pago antes de declarar operativo el servicio. Aplica las migraciones primero sobre D1 de prueba.
- Verifica el aviso de compra a `pedidos@cimstudio.es`, la confirmación al cliente, el acceso al pedido en Stripe y la recuperación de cupones tras caducar una sesión. Conserva los datos de envío en Stripe y limita el correo administrativo al resumen y referencia.
- Mantén `CAJITA_LIVE_ENABLED` y `CAJITA_LIVE_VERIFIED` en `false` hasta verificar la configuración de producción. Solicita autorización explícita antes de realizar cualquier cargo real de prueba.

## Identidad visual obligatoria

- La portada es la referencia visual. Toda página nueva y toda revisión de identidad debe cargar `/styles.css` seguido de `/cim-editorial.css`. `styles.css` define la paleta, tipografía y controles originales. `cim-editorial.css` ofrece componentes y estilos de texto reutilizables que parten de esos valores. Los estilos de página resuelven únicamente la distribución, el espaciado entre bloques y sus puntos de adaptación. No introduzcas otra paleta, tipografía, escala o estilo de control sin autorización expresa de CIM Studio.
- Fondo de las páginas `--page-background` (`#f7f6f4`), texto y títulos `--ink` (`#292a26`), texto secundario `--muted` (`#77766f`) y divisores `--line` (`#d7d5ce`). Usa espacio y divisores de 1 px para separar secciones. `--paper` (`#f8f7f3`) corresponde a los controles y superficies existentes de la portada. No lo uses como fondo alterno para bloques editoriales. Evita marrones, beiges, sombras y degradados en la interfaz. Conserva los colores originales de las fotografías.
- Títulos en Georgia mediante `--serif`, de peso normal y color `--ink`. Reutiliza `h1`, `h2` y `.cim-heading-small` para el tercer nivel. Para todo el texto restante usa Montserrat autoalojada. Base de 13 px, peso 300 e interlineado 1,7. Usa `.cim-copy` para texto editorial de 12 px, peso 400 e interlineado 1,9 y `.cim-small` para notas de 11 px, peso 400 e interlineado 1,7. Usa peso 500 con `.cim-emphasis` para el énfasis puntual. Los enlaces y el texto legal heredan la escala y familia del contexto.
- Reutiliza `.primary` para las acciones principales y `.cim-action` para el mismo tratamiento con flecha en enlaces y botones de contenido. Montserrat a 10 px y peso 400, interletraje de 0,8 px, borde de 1 px, altura mínima de 46 px y relleno de 17 × 28 px en escritorio y 15 × 23 px hasta 1100 px. Mantén inversión al pasar el cursor, al enfocar o pulsar, y respeta la preferencia de movimiento reducido.
- Reutiliza los estilos nativos compartidos de formularios. Campos de 12 px y peso 500, etiquetas de 10 px y peso 400, fondo transparente, borde inferior de 1 px `#aaa89e` y placeholder `#6b6c65`. Conserva el contorno de foco original. Usa líneas de `currentColor` para los iconos y `.cim-section-rule` para los separadores.
- Antes de publicar cambios visuales, compara estilos calculados y capturas de escritorio y móvil contra la portada. Comprueba también los formularios, mensajes y paneles privados afectados.

## Caché y publicación de Recomienda

- El HTML de `/recomienda/` debe revalidarse en cada visita, también con UTM. Los enlaces privados con `acceso` y las API mantienen `no-store`.
- Ejecuta el build completo. `scripts/version-referral-assets.mjs` genera los nombres públicos de CSS y JavaScript local a partir de su contenido y actualiza el HTML. Conserva los nombres versionados de las fuentes y la política inmutable de los recursos con huella.
- Comprueba en producción las cabeceras y los nombres publicados con URL limpia y UTM. Prueba una recarga normal en un perfil que ya haya visitado la página, con la caché habilitada. Si Cloudflare entrega HTML antiguo tras un despliegue, purga solo las variantes de HTML afectadas y repite la comprobación.
