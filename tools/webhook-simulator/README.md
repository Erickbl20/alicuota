# Simulador de webhooks de Mercado Pago

Envía webhooks `payment` firmados exactamente como los firma Mercado Pago
(`x-signature: ts=...,v1=HMAC-SHA256("id:<id>;request-id:<rid>;ts:<ts>;")`) a la Edge Function `mp-webhook`.

Requiere que la función tenga `MP_MOCK=true`: el monto y la tienda viajan en el cuerpo en lugar de consultarse en la API de Mercado Pago. Todo lo demás (firma, duplicados, recibo on-chain) es el camino real.

```bash
export MP_WEBHOOK_SECRET=...   # el mismo valor configurado en Supabase
URL=https://<ref>.supabase.co/functions/v1/mp-webhook

python3 enviar_webhook_mp.py $URL                 # un pago válido
python3 enviar_webhook_mp.py $URL --monto 119     # pago de S/ 119
python3 enviar_webhook_mp.py $URL --repetir       # mismo pago 2 veces → el 2.º se rechaza por duplicado
python3 enviar_webhook_mp.py $URL --falso         # firma inválida → 401
python3 enviar_webhook_mp.py $URL --rafaga 5      # 5 pagos seguidos
```

Sin dependencias: solo la biblioteca estándar de Python 3.
