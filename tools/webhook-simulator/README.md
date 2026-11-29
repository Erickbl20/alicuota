# Simulador de webhooks de venta

Envía ventas como webhooks firmados a la Edge Function `mp-webhook`, igual que lo haría un medio de cobro conectado. Usa el formato del primer conector implementado (notificación `payment` de Mercado Pago):
`x-signature: ts=...,v1=HMAC-SHA256("id:<id>;request-id:<rid>;ts:<ts>;")`.

Requiere que la función tenga `MP_MOCK=true`: el monto y la tienda viajan en el cuerpo en lugar de consultarse en la API del medio de cobro. Todo lo demás (firma, duplicados, recibo on-chain) es el camino real.

```bash
export MP_WEBHOOK_SECRET=...   # el mismo valor configurado en Supabase
URL=https://<ref>.supabase.co/functions/v1/mp-webhook

python3 enviar_webhook_mp.py $URL                 # una venta válida
python3 enviar_webhook_mp.py $URL --monto 119     # venta de S/ 119
python3 enviar_webhook_mp.py $URL --repetir       # misma venta 2 veces → la 2.ª se rechaza por duplicada
python3 enviar_webhook_mp.py $URL --falso         # firma inválida → 401
python3 enviar_webhook_mp.py $URL --rafaga 5      # 5 ventas seguidas
```

Sin dependencias: solo la biblioteca estándar de Python 3.
