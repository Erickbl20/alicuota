<div align="center">

# Alícuota

**La línea de crédito que se paga sola con un porcentaje de cada venta.**

Para tiendas que cobran con Mercado Pago, financiada por un fondo abierto de inversores en Solana.

[**Demo en vivo →**](https://alicuota.vercel.app) · [Guion para el jurado](docs/GUION_DEMO.md) · [Arquitectura](docs/ARQUITECTURA.md) · [Economía](docs/ECONOMIA.md)

`Solana devnet` · `Anchor` · `Next.js` · `Supabase` · `Mercado Pago (webhooks)`

Construido para el **Dev3pack Global Hackathon 2026**.

</div>

---

> **English TL;DR** — Alícuota is revenue-based financing for small online stores that get paid through Mercado Pago. A store gets a credit line sized by its real sales history; it repays automatically with a fixed slice (the *alícuota*, 8–10 %) of every verified sale, and the line grows with every sale. The money comes from an open investor pool on Solana: investors deposit, get pool shares, and earn the 5 % fee stores pay. Every sale leaves a receipt on-chain, so the same payment can never be counted twice, and anyone can audit the pool to the lamport. Live demo on devnet: https://alicuota.vercel.app

---

## El problema que vimos

Una tienda pequeña que vende por internet en Perú cobra casi todo con Mercado Pago. Vende todos los días, pero vive con un problema de caja: tiene que pagar el inventario **antes** de venderlo. Cuando pide un préstamo, le piden garantías, historial bancario o una cuota fija mensual que no entiende de temporadas bajas.

Lo curioso es que la información para darle crédito ya existe: **cada venta que cobra queda registrada en Mercado Pago**. Lo que falta es una forma de convertir ese flujo de ventas en crédito, y alguien dispuesto a poner el capital.

## Qué hace Alícuota

Alícuota une a dos personas que hoy no se encuentran:

| | La tienda | El inversor |
|---|---|---|
| **Qué quiere** | Capital para inventario, sin cuota fija | Rendimiento respaldado por ventas reales |
| **Qué hace** | Conecta su wallet y su historial de ventas | Deposita en el fondo y recibe participaciones |
| **Qué recibe** | Una línea de crédito que retira cuando quiera | Su parte de la comisión que pagan las tiendas |
| **Cómo paga / cobra** | Sola: un % de cada venta, sin hacer nada | Retira su capital + ganancia cuando hay liquidez |

La idea central está en el nombre: una **alícuota** es una parte proporcional. La tienda no paga una cuota fija: paga una parte de lo que vende. Si un mes vende poco, paga poco. Si vende mucho, termina antes.

## Cómo funciona, paso a paso

```mermaid
sequenceDiagram
    autonumber
    actor T as Tienda
    participant MP as Mercado Pago
    participant O as Oráculo (Supabase)
    participant P as Programa Alícuota (Solana)
    actor I as Inversor

    I->>P: deposit(SOL) → recibe participaciones del fondo
    T->>O: alta: wallet + historial de 90 días
    O->>O: puntaje de riesgo 0–100
    O->>P: approve_advance(cupo, alícuota, comisión, puntaje)
    T->>P: draw_advance(monto) → el fondo le transfiere el dinero
    loop cada venta
        MP->>O: webhook "payment" firmado (HMAC)
        O->>O: verifica firma + descarta duplicados
        O->>P: record_sale(payment_id, monto)
        P->>P: cobra la alícuota, baja la deuda, sube el cupo, crea recibo único
    end
    I->>P: withdraw(participaciones) → capital + ganancia
```

1. **Alta de la tienda.** La tienda conecta su wallet. Alícuota lee sus últimos 90 días de ventas y calcula un **puntaje de riesgo** de 0 a 100 con una fórmula fija y pública: volumen (25 %), frecuencia (15 %), estabilidad semanal (15 %), reembolsos (20 %) y contracargos (25 %).
2. **Se abre la línea.** Con 80 puntos o más, cupo inicial de hasta **3 SOL** y alícuota del **8 %**. Entre 50 y 80, hasta **1 SOL** y alícuota del **10 %**. Menos de 50: rechazada. El cupo inicial nunca pasa del 30 % de las ventas mensuales de la tienda. El puntaje queda grabado en la cadena junto a la línea.
3. **La tienda retira.** Todo o una parte, cuando quiera, hasta su cupo disponible. Al retirar se suma una comisión fija del **5 %**. No hay intereses que crecen con el tiempo.
4. **Cada venta paga sola.** Mercado Pago avisa cada pago con un webhook firmado. El oráculo lo verifica y llama a `record_sale` en Solana, que:
   - cobra la alícuota (8–10 % de la venta) y la descuenta de la deuda,
   - **sube el cupo** un 10 % del monto de la venta, hasta 3 veces el cupo inicial,
   - crea un **recibo único** por ese pago: el mismo pago no puede registrarse dos veces.
5. **La línea se recicla.** Cuando la deuda llega a cero, la línea sigue abierta y más grande. Vender bien es la forma de conseguir más crédito.
6. **El inversor gana.** Cada comisión entra al fondo y sube el valor de cada participación. Al retirar, el inversor cambia sus participaciones por SOL al valor del momento.

## Cómo se recupera el dinero en producción

En producción, la tienda conecta su cuenta de Mercado Pago a Alícuota como **marketplace**. Mercado Pago permite que una plataforma cobre un `marketplace_fee` en cada pago: así la alícuota se descuenta **en el mismo momento del cobro**, antes de que el dinero llegue a la tienda. La tienda no tiene que acordarse de pagar ni puede "olvidarse".

El operador recibe esa alícuota en soles, deposita el equivalente en el fondo on-chain y el programa registra el pago. Por eso el programa no necesita permisos sobre la wallet de la tienda: la devolución viene del flujo de cobros, no de un débito automático.

## Por qué en Solana

- **El fondo no tiene dueño humano.** El dinero vive en una bóveda controlada por el programa (un PDA). Solo sale cuando una tienda retira dentro de su cupo o un inversor canjea sus participaciones.
- **Las reglas son públicas y no se negocian.** Topes de alícuota (50 %), comisión (30 %) y crecimiento del cupo (50 %) están en el código del programa.
- **Cada venta deja un recibo.** La cuenta `SaleReceipt` se crea con `init` y semilla `[sale, línea, payment_id]`. Un pago repetido falla en la cadena, aunque alguien saltara las protecciones del servidor.
- **Cualquiera puede auditar.** La página [/transparencia](https://alicuota.vercel.app/transparencia) recalcula el valor del fondo con los datos de la cadena y lo cuadra **al lamport** contra la suma de todas las líneas y el historial de eventos.
- **Costos de transacción mínimos.** Registrar cada venta por separado solo tiene sentido si cuesta fracciones de centavo.

## Seguridad: tres capas contra ventas falsas o repetidas

| Capa | Dónde | Qué detiene |
|---|---|---|
| Firma HMAC-SHA256 del webhook (`x-signature`) | Oráculo | Webhooks falsos que no vienen de Mercado Pago |
| `mp_payment_id` UNIQUE en la base de datos | Supabase | Reintentos y duplicados antes de tocar la cadena |
| Recibo `SaleReceipt` por pago (PDA con `init`) | Programa | Doble registro aunque todo lo anterior falle |

Además: solo la llave del oráculo registrada en el fondo puede llamar `record_sale`; solo la wallet de la tienda puede retirar de su línea; el retiro de inversores está limitado por la liquidez real de la bóveda; toda la aritmética es verificada (`checked_*`, redondeo a favor del fondo). La demo permite **atacar en vivo**: enviar un pago repetido o con firma falsa y ver cómo se rechaza.

## Qué es real y qué es simulado (en esta demo)

Preferimos decirlo claro:

| Real | Simulado |
|---|---|
| Programa Anchor desplegado en **devnet** | Las ventas y el historial de 90 días (perfiles buena / normal / mala) |
| Movimientos de SOL entre fondo, tiendas e inversores | La tasa simbólica **1 SOL = US$ 500** (SOL de devnet no tiene valor) |
| Recibo on-chain por pago y rechazo de duplicados | La conexión real con Mercado Pago (el webhook simulado viaja por **el mismo camino** firmado que uno real) |
| Firma HMAC y verificación del webhook | El oráculo es centralizado (una llave) |
| Participaciones del fondo y retiro con ganancia | El valor del fondo todavía no descuenta impagos |
| Auditoría al lamport en /transparencia | |

## Pruébalo en 3 minutos

1. Instala **Phantom** (o Solflare) y cámbiala a **Solana Devnet**. Consigue SOL de prueba en [faucet.solana.com](https://faucet.solana.com).
2. Entra a **[alicuota.vercel.app](https://alicuota.vercel.app)**.
3. **Como inversor** → `/inversor`: deposita SOL, mira tus participaciones y su valor.
4. **Como tienda** → `/tienda/alta`: registra una tienda con un perfil (buena / normal / mala), mira el puntaje y la línea que se abre, retira, y genera ventas simuladas. Mira cómo baja la deuda y sube el cupo con cada venta.
5. **Intenta hacer trampa**: repite un pago o envía uno con firma falsa. El sistema lo rechaza.
6. **Audita** → `/transparencia`: los números del fondo, leídos de Solana y cuadrados al lamport.

Sin wallet también puedes ver `/demo`: tres tiendas de ejemplo con 90 días de ventas, en modo lectura. El guion completo está en [docs/GUION_DEMO.md](docs/GUION_DEMO.md).

## Direcciones en devnet

| Cuenta | Dirección |
|---|---|
| Programa | [`3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou`](https://explorer.solana.com/address/3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou?cluster=devnet) |
| Fondo (Pool) | [`6oaXg9by14Pfw432nyRTUhbWY6o4bTfZVqxkLC8HBG85`](https://explorer.solana.com/address/6oaXg9by14Pfw432nyRTUhbWY6o4bTfZVqxkLC8HBG85?cluster=devnet) |
| Bóveda (wSOL) | [`GUKoQiFn6ERDw7ksq4NRx8mmz1bZQxu8Lo9GYp6nyWfE`](https://explorer.solana.com/address/GUKoQiFn6ERDw7ksq4NRx8mmz1bZQxu8Lo9GYp6nyWfE?cluster=devnet) |
| Token de participación | [`Doj29Dpq7qQC2hjVHmxSJPztKQiU3hng9EEyL8iRZa3K`](https://explorer.solana.com/address/Doj29Dpq7qQC2hjVHmxSJPztKQiU3hng9EEyL8iRZa3K?cluster=devnet) |
| Oráculo | [`QKfofRUmouP49NxEqJAC2d5J6WA3knKXEma7cXUdnLP`](https://explorer.solana.com/address/QKfofRUmouP49NxEqJAC2d5J6WA3knKXEma7cXUdnLP?cluster=devnet) |

## El negocio

**Para quién.** Tiendas online pequeñas y medianas de Latinoamérica que ya cobran con Mercado Pago, empezando por Perú (montos en soles). No necesitan banco, garantías ni papeles: su historial de cobros es su carta de presentación.

**Cuánto cuesta para la tienda.** Una comisión fija del 5 % sobre lo que retira. Nada más. Sin intereses por mora, sin cuota fija. Ejemplo:

> Una tienda con S/ 15 000 de ventas al mes y puntaje 65 abre una línea de 1 SOL (US$ 500 a la tasa simbólica). Retira todo y debe 1,05 SOL. Con una alícuota del 10 %, devuelve unos 0,8 SOL al mes **sin hacer nada**: termina de pagar en unas **6 semanas**. Mientras tanto, cada venta sube su cupo; en unos tres meses llega a su máximo de 3 SOL.

**Cuánto gana el inversor.** Cada vez que el capital da una vuelta completa (préstamo → retiro → devolución por ventas), el fondo gana el 5 %. Si una vuelta dura unas 6 semanas, el capital puede girar unas 8 veces al año: un **rendimiento bruto de dos dígitos**, antes de impagos y del capital que queda sin prestar. El detalle y los supuestos están en [docs/ECONOMIA.md](docs/ECONOMIA.md).

**Cómo gana Alícuota.** En la demo, el 100 % de la comisión va al fondo de inversores. En producción, Alícuota retiene una parte de esa comisión como **tarifa de protocolo** (por ejemplo, 1 de los 5 puntos). El ingreso crece con el volumen de ventas que pasa por el sistema, no con el número de préstamos.

**Por qué ahora.** Mercado Pago ya expone lo que hace falta (webhooks firmados de pagos y `marketplace_fee` para cobrar en el momento). Solana hace barato registrar cada venta. Lo que no existía era la pieza que conecta las dos cosas: un fondo abierto, con reglas públicas, que presta contra flujo de ventas.

## Arquitectura del repositorio

Monorepo con tres paquetes que se despliegan por separado:

```
alicuota/
├── programs/alicuota/       Programa Anchor (Rust): fondo, líneas, ventas, participaciones
│   ├── src/instructions/    initialize_pool, fund_pool, approve_advance, draw_advance,
│   │                        record_sale, close_advance, set_oracle, deposit, withdraw
│   └── tests/               12 pruebas end-to-end en LiteSVM
├── app/                     Frontend Next.js 16 + wallet adapter (desplegado en Vercel)
│   ├── src/app/             /, /tienda, /tienda/alta, /inversor, /transparencia, /demo, /faq
│   ├── src/idl/             IDL del programa
│   └── scripts/             Setup de devnet, siembra de tiendas, e2e y auditoría
├── supabase/
│   ├── functions/           Edge Functions (Deno): oráculo y backend
│   │   ├── mp-webhook/      Recibe y verifica el webhook de Mercado Pago → record_sale
│   │   ├── onboard-store/   Alta, historial simulado, puntaje → approve_advance
│   │   ├── simulate-sale/   Ventas de demo firmadas por el servidor (mismo camino que MP)
│   │   ├── record-activity/ Historial "Mi actividad" verificado contra la cadena
│   │   └── _shared/         Puntaje de riesgo, cliente Solana, utilidades HTTP
│   └── migrations/          Esquema Postgres + RLS de solo lectura
├── tools/webhook-simulator/ Script Python que firma webhooks como Mercado Pago
└── docs/                    Arquitectura, economía, guion de demo, marca
```

Más detalle en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Correrlo localmente

Requisitos: Rust + Anchor (versión en [`rust-toolchain.toml`](rust-toolchain.toml)), Solana CLI, Node 20+, Supabase CLI.

```bash
# Programa: compilar y probar (LiteSVM, sin validador local)
anchor build
cargo test

# Frontend
cd app
cp .env.example .env.local      # NEXT_PUBLIC_DEMO_MODE=true funciona sin backend
npm install
npm run dev                     # http://localhost:3000

# Backend (Supabase)
supabase db push
supabase functions deploy mp-webhook onboard-store simulate-sale record-activity
# Secretos: MP_WEBHOOK_SECRET, ORACLE_SECRET_KEY, SERVER_ADMIN_SECRET_KEY, POOL_ADMIN, POOL_MINT, MP_MOCK=true

# Simular un webhook firmado de Mercado Pago
export MP_WEBHOOK_SECRET=...
python3 tools/webhook-simulator/enviar_webhook_mp.py https://<ref>.supabase.co/functions/v1/mp-webhook --repetir
```

Desde la raíz también hay atajos: `npm run dev`, `npm run build:program`, `npm run test:program`, `npm run audit`.

## Qué sigue

1. **Mercado Pago real**: OAuth de marketplace y `marketplace_fee` en pagos de producción (el webhook ya verifica la firma real y consulta la API de pagos).
2. **Stablecoin en mainnet**: el programa ya es agnóstico al token (usa `token_interface`); el fondo pasa de wSOL de prueba a USDC.
3. **Provisión por impagos**: el valor del fondo descuenta las líneas con atraso, y una reserva absorbe las primeras pérdidas.
4. **Oráculo descentralizado**: varias firmas independientes por pago en lugar de una sola llave.
5. **Tramos de riesgo**: inversores que eligen fondos conservadores o de mayor rendimiento.

## Equipo

Hecho en 48 horas por estudiantes para el Dev3pack Global Hackathon 2026.

- Anthony — _(rol / GitHub)_
- Miguel — _(rol / GitHub)_
- _(completar)_

## Licencia

[MIT](LICENSE)
