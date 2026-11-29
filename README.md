<div align="center">

<img src="docs/marca/logo.png" alt="Alícuota" width="220" />

# Alícuota

**Crédito basado en ventas verificadas, cobres con lo que cobres.**

Una línea de crédito para tiendas que crece con cada venta verificada y se paga sola con un porcentaje de cada venta. La financia un fondo abierto de inversores en Solana.

[**Demo en vivo →**](https://alicuota.vercel.app) · [Guion para el jurado](docs/GUION_DEMO.md) · [Arquitectura](docs/ARQUITECTURA.md) · [Economía](docs/ECONOMIA.md)

`Solana devnet` · `Anchor` · `Next.js` · `Supabase` · `Webhooks firmados`

Construido para el **Dev3pack Global Hackathon 2026**.

</div>

---

**Language / Idioma:** [English](#english) · [Español](#español) · [Repo structure, addresses & setup](#repository-structure--estructura-del-repositorio)

---

<a id="english"></a>

## English

### The problem

Small online stores sell every day, but they have a cash-flow problem: inventory must be paid for **before** it sells. Banks ask for collateral, credit history and a fixed monthly installment that ignores slow seasons. Meanwhile, the best proof that a store can repay — its stream of collected sales — already exists inside the payment gateways, online stores and POS systems it uses, and counts for nothing.

### What Alícuota does

Revenue-based financing, on-chain, **independent of the payment method**. A store connects its sales and gets a **credit line sized by its real sales history**. It repays automatically with a fixed slice of every verified sale — the *alícuota* (Spanish for "proportional share"), 8–10 % — and **the line grows with every sale**. No fixed installment: a slow month means a small payment. The capital comes from an **open investor pool on Solana**: investors deposit, receive pool shares, and earn the 5 % fee stores pay when they draw.

### How it works

1. **Connect your sales & get evaluated** — the store creates its profile with its wallet (`/tienda/crear`); we score its last 90 days of sales (see below). The score is written on-chain with the line.
2. **Credit line opens** — `approve_advance`: initial limit, max limit, retention %, fee, risk score.
3. **Draw** — `draw_advance`: the store withdraws any amount up to its available limit; a flat 5 % fee is added. No compounding interest.
4. **Every sale repays** — the payment method sends a signed webhook for each sale → our oracle verifies it → `record_sale` on Solana retains 8–10 % of the sale against the debt, **raises the limit by 10 % of the sale** (up to 3× the initial limit) and creates a **unique `SaleReceipt` per payment**, so the same payment can never be counted twice.
5. **The line recycles** — once repaid, it stays open and bigger. Selling well is how you earn more credit.
6. **Investors earn** — fees raise the pool's NAV; investors redeem shares for capital + yield, limited by available liquidity.

### Any payment method: connectors

The Solana program doesn't know where a sale comes from — it only accepts sales signed by the oracle. Each payment method is just a **connector**: a signed webhook plus, when the method has an API, a lookup of the payment before recording it.

| Connector | Status |
|---|---|
| Signed-webhook API ("Alícuota Connect") | **Working** — HMAC signature, duplicate rejection, on-chain receipt |
| Mercado Pago | First connector built: verifies its `x-signature` and queries its Payments API |
| Izipay, Niubiz, Culqi, Shopify | Roadmap |

Repayment in production is collected at payment time wherever the method supports split payments (e.g. Mercado Pago's `marketplace_fee`), so the alícuota is deducted before the money reaches the store. No debit permissions over the store's wallet are needed.

**Payment companies are partners, not competitors.** They can offer credit to their merchants without risking their balance sheet — the investor pool provides the capital — in exchange for verified sales data and a share of the fee. And the more connectors a store has, the more reliable and harder to game its score becomes.

### How a store is evaluated

A fixed, public, linear formula (0–100) over the last 90 days — no black-box model (`supabase/functions/_shared/risk.ts`):

| Factor | Weight | Worst (0) | Best (1) |
|---|---|---|---|
| 30-day sales volume | 25 | S/ 2,000 | S/ 30,000 |
| Sales per day | 15 | 1 | 12 |
| Weekly stability (coefficient of variation) | 15 | 0.5 | 0 |
| Refund rate | 20 | 15 % | 2 % |
| Chargeback rate | 25 | 3 % | 0 % |

| Score | Decision | Initial limit | Retention per sale |
|---|---|---|---|
| ≥ 80 | Approved | up to 3 SOL (US$ 1,500) | 8 % |
| 50 – 79.9 | Approved | up to 1 SOL (US$ 500) | 10 % |
| < 50 | Rejected | — | — |

The initial limit never exceeds 30 % of one month of sales. The score is **re-computed on every payment, refund and chargeback**, so evaluation is continuous, not a one-off.

### Business model

- **Store cost:** flat 5 % on the amount drawn. No late fees, no fixed installment.
- **Investor yield:** 5 % every time capital completes a loop (draw → repaid by sales). With ~6-week loops that's a double-digit gross annual yield before defaults and idle liquidity ([details](docs/ECONOMIA.md)).
- **Alícuota revenue:** in the demo 100 % of the fee goes to investors; in production Alícuota keeps a **protocol fee** (e.g. 1 of the 5 points), part of which can be shared with connector partners. Revenue scales with sales volume flowing through the system.

### Why Solana

The pool vault is a program PDA — no human custody. Hard caps (retention ≤ 50 %, fee ≤ 30 %, growth ≤ 50 %) live in the program. One receipt account per sale makes double-counting impossible on-chain. Anyone can audit the pool **to the lamport** at [/transparencia](https://alicuota.vercel.app/transparencia). And recording every single sale only makes sense when a transaction costs fractions of a cent.

### Security & privacy

**Three layers against fake or duplicated sales:** HMAC-SHA256 webhook signature (oracle) → UNIQUE payment id (Postgres) → `SaleReceipt` PDA created with `init` (program). Only the registered oracle key can call `record_sale`; only the store's wallet can draw. The demo lets you **attack it live** (replayed payment, forged signature) and watch it get rejected.

**Verified activity history ("My activity"):** after each deposit, withdrawal or draw, the browser sends only the transaction signature. The `record-activity` Edge Function fetches it from devnet, checks it was emitted by our program for the current pool, reads the event (`InvestorDeposited`, `InvestorWithdrew`, `AdvanceDrawn`) and stores it. Nobody can invent movements.

**Each wallet sees only its own data.** Without a connected wallet, `/inversor` and `/tienda` show a welcome screen; only the pool totals are public. The three sample stores live on a separate read-only `/demo` page.

### Sponsor technologies used

| Sponsor | How we use it |
|---|---|
| **Solana** | Anchor program on devnet: investor pool, credit lines, per-sale receipts, pool shares, events for auditing |
| **Supabase** | Edge Functions as the oracle and backend (webhook verification, scoring, store creation, verified activity), Postgres with read-only RLS for the app |

Also used (not sponsors): Next.js on Vercel, Phantom / Solflare wallets.

### What's real vs. simulated

**Real:** the Anchor program on devnet, SOL moving between pool/stores/investors, on-chain receipts and duplicate rejection, HMAC verification, pool shares with yield, verified activity history, lamport-level audit.
**Simulated:** sales and 90-day histories (good / average / bad profiles), the symbolic rate 1 SOL = US$ 500, live payment-method connections (simulated sales go through **the same signed path** a real connector uses), a centralized single-key oracle; the pool value doesn't yet provision for defaults.

### Try it in 3 minutes

Phantom on **Devnet** + test SOL from [faucet.solana.com](https://faucet.solana.com) → [alicuota.vercel.app](https://alicuota.vercel.app) → deposit at `/inversor` → create a store at `/tienda/crear` → draw and simulate sales at `/tienda` → try a replayed or forged payment → check "My activity" → audit at `/transparencia`. No wallet? `/demo` shows three sample stores read-only. The UI is available in English and Spanish, with an FAQ at `/faq`. Full judge walkthrough (Spanish): [docs/GUION_DEMO.md](docs/GUION_DEMO.md).

### What's next

1. First live connector with a pilot partner (Mercado Pago is ready: real signature verification + Payments API lookup), then Izipay, Niubiz, Culqi and Shopify.
2. Mainnet stablecoin: the program is token-agnostic (`token_interface`); the pool moves from test wSOL to USDC.
3. Default provisioning: NAV marks down delinquent lines; a first-loss reserve.
4. Decentralized oracle: multiple independent signatures per payment.
5. Risk tranches: conservative vs. higher-yield pools.

---

<a id="español"></a>

## Español

### El problema que vimos

Una tienda pequeña que vende por internet vende todos los días, pero vive con un problema de caja: tiene que pagar el inventario **antes** de venderlo. Cuando pide un préstamo, le piden garantías, historial bancario o una cuota fija mensual que no entiende de temporadas bajas.

Lo curioso es que la información para darle crédito ya existe: **cada venta que cobra queda registrada** en su pasarela de pagos, su tienda online o su POS. Lo que falta es una forma de convertir ese flujo de ventas en crédito, y alguien dispuesto a poner el capital.

### Qué hace Alícuota

Alícuota une a dos personas que hoy no se encuentran:

| | La tienda | El inversor |
|---|---|---|
| **Qué quiere** | Capital para inventario, sin cuota fija | Rendimiento respaldado por ventas reales |
| **Qué hace** | Crea su tienda con su wallet y conecta sus ventas | Deposita en el fondo y recibe participaciones |
| **Qué recibe** | Una línea de crédito que retira cuando quiera | Su parte de la comisión que pagan las tiendas |
| **Cómo paga / cobra** | Sola: un % de cada venta, sin hacer nada | Retira su capital + ganancia cuando hay liquidez |

La idea central está en el nombre: una **alícuota** es una parte proporcional. La tienda no paga una cuota fija: paga una parte de lo que vende. Si un mes vende poco, paga poco. Si vende mucho, termina antes. Y no importa con qué cobre.

### Cómo funciona, paso a paso

```mermaid
sequenceDiagram
    autonumber
    actor T as Tienda
    participant C as Medio de cobro<br/>(pasarela, tienda online, POS)
    participant O as Oráculo (Supabase)
    participant P as Programa Alícuota (Solana)
    actor I as Inversor

    I->>P: deposit(SOL) → recibe participaciones del fondo
    T->>O: crear tienda: wallet + historial de 90 días
    O->>O: puntaje de riesgo 0–100
    O->>P: approve_advance(cupo, alícuota, comisión, puntaje)
    T->>P: draw_advance(monto) → el fondo le transfiere el dinero
    loop cada venta
        C->>O: webhook firmado (HMAC)
        O->>O: verifica firma + descarta duplicados
        O->>P: record_sale(payment_id, monto)
        P->>P: cobra la alícuota, baja la deuda, sube el cupo, crea recibo único
    end
    I->>P: withdraw(participaciones) → capital + ganancia
```

1. **Conecta tus ventas.** La tienda se crea con su wallet en `/tienda/crear`. Alícuota lee sus últimos 90 días de ventas y calcula un **puntaje de riesgo** (ver abajo).
2. **Se abre la línea.** Según el puntaje se fija el cupo inicial, la alícuota y el cupo máximo. El puntaje queda grabado en la cadena junto a la línea.
3. **La tienda retira.** Todo o una parte, cuando quiera, hasta su cupo disponible. Al retirar se suma una comisión fija del **5 %**. No hay intereses que crecen con el tiempo.
4. **Cada venta paga sola.** El medio de cobro avisa cada venta con un webhook firmado. El oráculo lo verifica y llama a `record_sale` en Solana, que:
   - cobra la alícuota (8–10 % de la venta) y la descuenta de la deuda,
   - **sube el cupo** un 10 % del monto de la venta, hasta 3 veces el cupo inicial,
   - crea un **recibo único** por ese pago: el mismo pago no puede registrarse dos veces.
5. **La línea se recicla.** Cuando la deuda llega a cero, la línea sigue abierta y más grande. Vender bien es la forma de conseguir más crédito.
6. **El inversor gana.** Cada comisión entra al fondo y sube el valor de cada participación. Al retirar, el inversor cambia sus participaciones por SOL al valor del momento.

### Cómo evaluamos a una tienda

No usamos un modelo de caja negra. El puntaje es una **fórmula lineal fija y pública** de 0 a 100 sobre los últimos 90 días de cobros ([`supabase/functions/_shared/risk.ts`](supabase/functions/_shared/risk.ts)). Cada factor se lleva a una escala de 0 a 1 entre un valor "peor" y uno "mejor", y se multiplica por su peso:

| Factor | Qué mide | Peso | Peor (0) | Mejor (1) |
|---|---|---|---|---|
| Volumen | Ventas de los últimos 30 días | 25 | S/ 2 000 | S/ 30 000 |
| Frecuencia | Ventas por día | 15 | 1 | 12 |
| Estabilidad | Coeficiente de variación de las ventas semanales | 15 | 0,5 | 0 |
| Reembolsos | Reembolsos / ventas aprobadas | 20 | 15 % | 2 % |
| Contracargos | Contracargos / ventas aprobadas | 25 | 3 % | 0 % |

El 45 % del peso está en reembolsos y contracargos: no solo importa cuánto vende la tienda, sino **si sus clientes quedan conformes**.

| Puntaje | Decisión | Cupo inicial | Alícuota por venta | Cupo máximo |
|---|---|---|---|---|
| ≥ 80 | Aprobada | hasta 3 SOL (US$ 1 500) | 8 % | 9 SOL |
| 50 – 79,9 | Aprobada | hasta 1 SOL (US$ 500) | 10 % | 3 SOL |
| < 50 | Rechazada | — | — | — |

Tres reglas más:

- **Cupo prudente:** el cupo inicial nunca supera el 30 % de las ventas de un mes.
- **Evaluación continua:** el puntaje se recalcula con **cada pago, reembolso o contracargo** que llega por el webhook, no solo al crear la tienda.
- **Auditable:** el puntaje con el que se aprobó la línea queda grabado en la cuenta on-chain (`risk_score`), y la página de la tienda muestra el desglose por factor.

### Cualquier medio de cobro: conectores

El programa en Solana no sabe de dónde viene una venta: solo acepta ventas firmadas por el oráculo. Cada medio de cobro es un **conector**: un webhook firmado y, si el medio tiene API, una consulta del pago antes de registrarlo.

| Conector | Estado |
|---|---|
| API de webhook firmado ("Alícuota Connect") | **Funcionando**: firma HMAC, rechazo de duplicados y recibo en la cadena |
| Mercado Pago | Primer conector preparado: verifica su `x-signature` y consulta su API de pagos |
| Izipay, Niubiz, Culqi, Shopify | Hoja de ruta |

**Cómo se recupera el dinero en producción.** Donde el medio de cobro permite dividir pagos (por ejemplo, el `marketplace_fee` de Mercado Pago), la alícuota se descuenta **en el mismo momento del cobro**, antes de que el dinero llegue a la tienda. El operador deposita el equivalente en el fondo on-chain y el programa registra la venta. Por eso no hace falta ningún permiso sobre la wallet de la tienda.

**Las empresas de pagos son socias, no rivales.** Con Alícuota pueden ofrecer crédito a sus comercios sin arriesgar su balance, porque el capital lo pone el fondo. A cambio comparten ventas verificadas y reciben una parte de la comisión. Y cuantos más conectores tiene una tienda, más confiable y más difícil de manipular es su puntaje.

### Por qué en Solana

- **El fondo no tiene dueño humano.** El dinero vive en una bóveda controlada por el programa (un PDA). Solo sale cuando una tienda retira dentro de su cupo o un inversor canjea sus participaciones.
- **Las reglas son públicas y no se negocian.** Topes de alícuota (50 %), comisión (30 %) y crecimiento del cupo (50 %) están en el código del programa.
- **Cada venta deja un recibo.** La cuenta `SaleReceipt` se crea con `init` y semilla `[sale, línea, payment_id]`. Un pago repetido falla en la cadena, aunque alguien saltara las protecciones del servidor.
- **Cualquiera puede auditar.** La página [/transparencia](https://alicuota.vercel.app/transparencia) recalcula el valor del fondo con los datos de la cadena y lo cuadra **al lamport** contra la suma de todas las líneas y el historial de eventos.
- **Costos de transacción mínimos.** Registrar cada venta por separado solo tiene sentido si cuesta fracciones de centavo.

### Seguridad y privacidad

| Capa | Dónde | Qué detiene |
|---|---|---|
| Firma HMAC-SHA256 del webhook | Oráculo | Ventas falsas que no vienen del medio de cobro |
| Id de pago UNIQUE en la base de datos | Supabase | Reintentos y duplicados antes de tocar la cadena |
| Recibo `SaleReceipt` por pago (PDA con `init`) | Programa | Doble registro aunque todo lo anterior falle |

Además: solo la llave del oráculo registrada en el fondo puede llamar `record_sale`; solo la wallet de la tienda puede retirar de su línea; el retiro de inversores está limitado por la liquidez real de la bóveda; toda la aritmética es verificada (`checked_*`, redondeo a favor del fondo). La demo permite **atacar en vivo**: enviar un pago repetido o con firma falsa y ver cómo se rechaza.

**Historial verificado ("Mi actividad").** Tras cada depósito, retiro de inversión o retiro de la tienda, el navegador envía solo la firma de la transacción. La Edge Function `record-activity` la busca en devnet, verifica que la emitió nuestro programa para el fondo actual, lee el evento (`InvestorDeposited`, `InvestorWithdrew` o `AdvanceDrawn`) y lo guarda. Nadie puede inventar movimientos.

**Cada wallet ve solo lo suyo.** Sin wallet conectada, `/inversor` y `/tienda` muestran una bienvenida con el paso a paso para empezar; lo único público son los totales del fondo. Las tres tiendas de ejemplo están aparte, en `/demo`, de solo lectura.

### Sponsors que usamos

| Sponsor | Para qué lo usamos |
|---|---|
| **Solana** | Programa Anchor en devnet: fondo de inversores, líneas de crédito, recibo por venta, token de participación y eventos para auditar |
| **Supabase** | Edge Functions como oráculo y backend (verificación del webhook, puntaje de riesgo, creación de tiendas, historial verificado) y Postgres con RLS de solo lectura para la app |

También usamos (no son sponsors): Next.js en Vercel y las wallets Phantom / Solflare.

### Qué es real y qué es simulado (en esta demo)

Preferimos decirlo claro:

| Real | Simulado |
|---|---|
| Programa Anchor desplegado en **devnet** | Las ventas y el historial de 90 días (perfiles buena / normal / mala) |
| Movimientos de SOL entre fondo, tiendas e inversores | La tasa simbólica **1 SOL = US$ 500** (SOL de devnet no tiene valor) |
| Recibo on-chain por pago y rechazo de duplicados | La conexión real con un medio de cobro (las ventas simuladas viajan por **el mismo camino** firmado que usa un conector real) |
| Firma HMAC y verificación del webhook | El oráculo es centralizado (una llave) |
| Participaciones del fondo y retiro con ganancia | El valor del fondo todavía no descuenta impagos |
| Historial "Mi actividad" verificado contra la cadena | |
| Auditoría al lamport en /transparencia | |

### Pruébalo en 3 minutos

1. Instala **Phantom** (o Solflare) y cámbiala a **Solana Devnet**. Consigue SOL de prueba en [faucet.solana.com](https://faucet.solana.com).
2. Entra a **[alicuota.vercel.app](https://alicuota.vercel.app)**.
3. **Como inversor** → `/inversor`: deposita SOL y mira, en lenguaje simple, cuánto invertiste, cuánto vale hoy y cuánto ganaste.
4. **Como tienda** → `/tienda` → **Crear mi tienda**: elige un perfil (buena / normal / mala), mira el puntaje y la línea que se abre, retira y genera ventas simuladas. Mira cómo baja la deuda y sube el cupo con cada venta.
5. **Intenta hacer trampa**: repite un pago o envía uno con firma falsa. El sistema lo rechaza.
6. Revisa **Mi actividad**: cada movimiento con enlace al explorador.
7. **Audita** → `/transparencia`: los números del fondo, leídos de Solana y cuadrados al lamport.

Sin wallet también puedes ver `/demo` (tres tiendas de ejemplo, solo lectura) y `/faq`. La app está en español e inglés. El guion completo está en [docs/GUION_DEMO.md](docs/GUION_DEMO.md).

### El negocio

**Para quién.** Tiendas online pequeñas y medianas de Latinoamérica, empezando por Perú (montos en soles), sin importar con qué cobren. No necesitan banco, garantías ni papeles: su historial de cobros es su carta de presentación.

**Cuánto cuesta para la tienda.** Una comisión fija del 5 % sobre lo que retira. Nada más. Sin intereses por mora, sin cuota fija. Ejemplo:

> Una tienda con S/ 15 000 de ventas al mes y puntaje 65 abre una línea de 1 SOL (US$ 500 a la tasa simbólica). Retira todo y debe 1,05 SOL. Con una alícuota del 10 %, devuelve unos 0,8 SOL al mes **sin hacer nada**: termina de pagar en unas **6 semanas**. Mientras tanto, cada venta sube su cupo; en unos tres meses llega a su máximo de 3 SOL.

**Cuánto gana el inversor.** Cada vez que el capital da una vuelta completa (préstamo → retiro → devolución por ventas), el fondo gana el 5 %. Si una vuelta dura unas 6 semanas, el capital puede girar unas 8 veces al año: un **rendimiento bruto de dos dígitos**, antes de impagos y del capital que queda sin prestar. El detalle y los supuestos están en [docs/ECONOMIA.md](docs/ECONOMIA.md).

**Cómo gana Alícuota.** En la demo, el 100 % de la comisión va al fondo de inversores. En producción, Alícuota retiene una parte de esa comisión como **tarifa de protocolo** (por ejemplo, 1 de los 5 puntos), y puede compartir una parte con los socios conectores. El ingreso crece con el volumen de ventas que pasa por el sistema, no con el número de préstamos.

**Por qué ahora.** Las pasarelas de pago ya avisan cada venta con webhooks firmados, y varias permiten dividir el cobro en el momento. Solana hace barato registrar cada venta. Lo que no existía era la pieza que conecta las dos cosas: un fondo abierto, con reglas públicas, que presta contra flujo de ventas, venga de donde venga.

### Qué sigue

1. **Primer conector real con un socio piloto**: Mercado Pago ya está preparado (verifica la firma real y consulta la API de pagos); luego Izipay, Niubiz, Culqi y Shopify.
2. **Stablecoin en mainnet**: el programa ya es agnóstico al token (usa `token_interface`); el fondo pasa de wSOL de prueba a USDC.
3. **Provisión por impagos**: el valor del fondo descuenta las líneas con atraso, y una reserva absorbe las primeras pérdidas.
4. **Oráculo descentralizado**: varias firmas independientes por pago en lugar de una sola llave.
5. **Tramos de riesgo**: inversores que eligen fondos conservadores o de mayor rendimiento.

---

## Repository structure · Estructura del repositorio

Monorepo con tres paquetes que se despliegan por separado:

```
alicuota/
├── programs/alicuota/       Programa Anchor (Rust): fondo, líneas, ventas, participaciones
│   ├── src/instructions/    initialize_pool, fund_pool, approve_advance, draw_advance,
│   │                        record_sale, close_advance, set_oracle, deposit, withdraw
│   └── tests/               12 pruebas end-to-end en LiteSVM
├── app/                     Frontend Next.js 16 + wallet adapter, ES/EN (desplegado en Vercel)
│   ├── src/app/             /, /inversor, /tienda, /tienda/crear, /transparencia, /demo, /faq
│   ├── src/idl/             IDL del programa
│   └── scripts/             Setup de devnet, siembra de tiendas, e2e y auditoría
├── supabase/
│   ├── functions/           Edge Functions (Deno): oráculo y backend
│   │   ├── mp-webhook/      Conector de ventas: verifica el webhook firmado → record_sale
│   │   ├── onboard-store/   Crear tienda: historial simulado, puntaje → approve_advance
│   │   ├── simulate-sale/   Ventas de demo firmadas por el servidor (mismo camino que un conector)
│   │   ├── record-activity/ Historial "Mi actividad" verificado contra la cadena
│   │   └── _shared/         Puntaje de riesgo, cliente Solana, utilidades HTTP
│   └── migrations/          Esquema Postgres + RLS de solo lectura
├── tools/webhook-simulator/ Script Python que firma webhooks de venta
└── docs/                    Arquitectura, economía, guion de demo, marca
```

Algunos nombres internos (`mp-webhook`, `MP_*`) vienen del primer conector y se mantienen por ahora; el resto del sistema no depende del medio de cobro. Más detalle en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Devnet addresses · Direcciones en devnet

| Cuenta | Dirección |
|---|---|
| Programa | [`3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou`](https://explorer.solana.com/address/3XRyZxWq4KxXbYySyESyv54PW833rWzfNex33aiLWKou?cluster=devnet) |
| Fondo (Pool) | [`6oaXg9by14Pfw432nyRTUhbWY6o4bTfZVqxkLC8HBG85`](https://explorer.solana.com/address/6oaXg9by14Pfw432nyRTUhbWY6o4bTfZVqxkLC8HBG85?cluster=devnet) |
| Bóveda (wSOL) | [`GUKoQiFn6ERDw7ksq4NRx8mmz1bZQxu8Lo9GYp6nyWfE`](https://explorer.solana.com/address/GUKoQiFn6ERDw7ksq4NRx8mmz1bZQxu8Lo9GYp6nyWfE?cluster=devnet) |
| Token de participación | [`Doj29Dpq7qQC2hjVHmxSJPztKQiU3hng9EEyL8iRZa3K`](https://explorer.solana.com/address/Doj29Dpq7qQC2hjVHmxSJPztKQiU3hng9EEyL8iRZa3K?cluster=devnet) |
| Oráculo | [`QKfofRUmouP49NxEqJAC2d5J6WA3knKXEma7cXUdnLP`](https://explorer.solana.com/address/QKfofRUmouP49NxEqJAC2d5J6WA3knKXEma7cXUdnLP?cluster=devnet) |

## Run locally · Correrlo localmente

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
# Variables de las funciones: MP_WEBHOOK_SECRET, ORACLE_SECRET_KEY, SERVER_ADMIN_SECRET_KEY,
#                             POOL_ADMIN, POOL_MINT, MP_MOCK=true

# Simular una venta con webhook firmado
python3 tools/webhook-simulator/enviar_webhook_mp.py https://<ref>.supabase.co/functions/v1/mp-webhook --repetir
```

Desde la raíz también hay atajos: `npm run dev`, `npm run build:program`, `npm run test:program`, `npm run audit`.

## Team · Equipo

Hecho en 48 horas por estudiantes para el Dev3pack Global Hackathon 2026.

- Anthony — _(rol / GitHub)_
- Miguel — _(rol / GitHub)_
- _(completar)_

## License · Licencia

[MIT](LICENSE)
