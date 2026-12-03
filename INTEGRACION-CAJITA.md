# Integración de la caja regalo con CIM Production

La integración queda desactivada por defecto. El Worker de reintentos y la cola solo se habilitan para Stripe Sandbox y un destino independiente del servicio real.

## Preparación de la prueba alojada

1. Desplegar la rama de CIM Production en un servicio Render de prueba ajeno a la base y el disco reales. Configurar una SQLite nueva, acceso de taller de prueba, `CIM_WEB_ORDERS_MODE=test`, `CIM_WEB_ORDERS_SECRET` y `CIM_INVOICE_ISSUANCE=0`. Mantener cualquier ruta al registro fiscal real fuera del servicio.
2. Verificar que la base D1 vinculada a `cim-referrals-test` es independiente. Exportar una copia de D1, comprobar que el SQL puede restaurarse en otra base y aplicar allí `migrations/0011_cajita_production_sync.sql`. Mantener intactas las tablas de cupones y GetResponse.
3. En Cloudflare Pages Sandbox, configurar `CAJITA_PRODUCTION_SYNC=test`, `CAJITA_PRODUCTION_URL` con el origen HTTPS del Render aislado, el secreto compartido `CAJITA_PRODUCTION_SECRET` y un secreto diferente `CAJITA_SYNC_CRON_SECRET`. Conservar `CAJITA_LIVE_ENABLED=false`, `CAJITA_LIVE_VERIFIED=false`, la clave Stripe Sandbox, el webhook existente y la lista autorizada de correos de prueba. Desplegar esta rama únicamente en el Sandbox.
4. Desplegar el Worker independiente con `config/cajita-production.test.jsonc` y configurar en el Worker el mismo `CAJITA_SYNC_CRON_SECRET` de Pages. La programación restaura envíos cada cinco minutos.
5. Comprar en `https://cim-referrals-test.pages.dev/cajita/` con una dirección autorizada por `REFERRALS_TEST_EMAILS` o `REFERRALS_TEST_EXTRA_EMAILS`. El buzón de avisos de prueba es `pedidos@cimstudio.es`. Confirmar en Stripe que la sesión indica modo de prueba antes de usar la tarjeta de Sandbox.
6. Confirmar el correo de compra y el correo interno con enlace al Render de prueba. Abrir **Pedidos → Web** en ese Render, buscar por la referencia del correo y comprobar cobro íntegro, IVA, datos de entrega y flujo de preparación. Repetir con recogida y envío.

## Cola y recuperación

El webhook firmado guarda el estado pagado, canjea los cupones y crea la entrada de cola en la misma transacción de D1. La cola solo guarda referencias de Stripe y datos técnicos. El Worker recupera la instantánea del pago y sus direcciones desde Stripe; el receptor guarda los importes y direcciones originales y usa tres identificadores únicos. Los metadatos de error no contienen direcciones, correos ni credenciales.

Para localizar pendientes en D1 de prueba:

```sql
SELECT order_id, attempts, last_error, production_order_id, next_attempt
FROM cajita_production_sync
WHERE delivered_at IS NULL
ORDER BY paid_at;
```

Tras tres intentos fallidos se intenta enviar un aviso interno. El correo de confirmación al cliente se envía desde el webhook y puede completarse durante una caída de CIM Production. El envío del aviso interno de alta se realiza después de recibir confirmación de CIM Production.
