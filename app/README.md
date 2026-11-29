# Alícuota · frontend

Next.js 16 + Solana wallet adapter. Desplegado en https://alicuota.vercel.app.

La documentación del proyecto está en el [README raíz](../README.md).

```bash
cp .env.example .env.local   # NEXT_PUBLIC_DEMO_MODE=true funciona sin backend
npm install
npm run dev
```

| Ruta | Qué muestra |
|---|---|
| `/` | Inicio y cómo funciona |
| `/inversor` | Depositar, ver participaciones y retirar con ganancia |
| `/tienda` | Tu tienda (solo la de tu wallet): retirar, simular ventas y ataques, deuda, cupo y "Mi actividad" |
| `/tienda/crear` | Crear tienda: historial simulado + puntaje + línea on-chain (`/tienda/alta` redirige aquí) |
| `/transparencia` | Auditoría del fondo al lamport, leída de Solana |
| `/demo` | Tres tiendas de ejemplo en modo lectura |
| `/faq` | Preguntas frecuentes |

`scripts/` contiene utilidades de devnet: creación del fondo (`setup-sol-pool.mjs`), siembra de tiendas, pruebas e2e y `audit.mjs`. Las direcciones vigentes están en `scripts/devnet.json`.
