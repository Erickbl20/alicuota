"""Simula webhooks `payment` de Mercado Pago firmados como los firma Mercado Pago.

Firma: header x-signature = "ts=<ts>,v1=<hmac>", con
       hmac = HMAC-SHA256(secreto, "id:<data.id>;request-id:<x-request-id>;ts:<ts>;") en hex.

Requiere que la Edge Function tenga MP_MOCK=true: el pago simulado viaja en el cuerpo
("mock": monto en soles y tienda), en lugar de consultarse en la API de Mercado Pago.

Uso:
  export MP_WEBHOOK_SECRET=...      # el mismo secreto configurado en Supabase
  URL=https://<proyecto>.supabase.co/functions/v1/mp-webhook
  python3 enviar_webhook_mp.py $URL                     # un pago valido (monto al azar)
  python3 enviar_webhook_mp.py $URL --monto 119         # pago de S/ 119
  python3 enviar_webhook_mp.py $URL --repetir           # mismo pago 2 veces -> el 2do es duplicado
  python3 enviar_webhook_mp.py $URL --falso             # firma invalida -> 401
  python3 enviar_webhook_mp.py $URL --rafaga 5          # 5 pagos seguidos (para la demo en vivo)
"""
import argparse, hashlib, hmac, json, os, random, time, urllib.error, urllib.request, uuid

PRECIOS = [49, 69, 79, 99, 119]


def firmar(secreto: str, data_id: str, request_id: str) -> str:
    ts = str(int(time.time() * 1000))
    manifiesto = f"id:{data_id};request-id:{request_id};ts:{ts};"
    v1 = hmac.new(secreto.encode(), manifiesto.encode(), hashlib.sha256).hexdigest()
    return f"ts={ts},v1={v1}"


def enviar(url: str, data_id: str, monto: float, tienda: str, firma: str, request_id: str):
    cuerpo = {
        "action": "payment.created",
        "api_version": "v1",
        "type": "payment",
        "live_mode": False,
        "data": {"id": data_id},
        "mock": {"amount": monto, "store_id": tienda},
    }
    req = urllib.request.Request(
        f"{url}?data.id={data_id}&type=payment",
        data=json.dumps(cuerpo).encode(),
        method="POST",
        headers={"Content-Type": "application/json", "x-signature": firma, "x-request-id": request_id},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            print(r.status, r.read().decode()[:300])
    except urllib.error.HTTPError as e:
        print(e.code, e.read().decode()[:300])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("--monto", type=float)
    ap.add_argument("--tienda", default="tienda-demo")
    ap.add_argument("--repetir", action="store_true")
    ap.add_argument("--falso", action="store_true")
    ap.add_argument("--rafaga", type=int, default=1)
    a = ap.parse_args()
    secreto = os.environ["MP_WEBHOOK_SECRET"]

    for _ in range(a.rafaga):
        data_id = str(random.randint(1_400_000_000, 1_499_999_999))
        monto = a.monto or random.choice(PRECIOS)
        request_id = str(uuid.uuid4())
        firma = firmar(secreto, data_id, request_id)
        if a.falso:
            firma = "ts=1,v1=" + "0" * 64
        print(f"Pago #{data_id} S/ {monto:.2f} -> ", end="", flush=True)
        enviar(a.url, data_id, monto, a.tienda, firma, request_id)
        if a.repetir:
            print("  reenvio (mismo pago) -> ", end="", flush=True)
            enviar(a.url, data_id, monto, a.tienda, firmar(secreto, data_id, request_id), request_id)


if __name__ == "__main__":
    main()
