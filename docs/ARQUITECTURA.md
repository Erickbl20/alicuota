# Arquitectura

```mermaid
flowchart LR
    subgraph Usuarios
      T[Tienda<br/>Phantom]
      I[Inversor<br/>Phantom]
    end
    MP[Medio de cobro<br/>pasarela · tienda online · POS<br/>webhook firmado]
    subgraph Supabase
      W[mp-webhook<br/>oráculo]
      ON[onboard-store]
      SS[simulate-sale]
      RA[record-activity]
      DB[(Postgres<br/>stores · payments<br/>sales_history · activity)]
    end
    subgraph Solana devnet
      PR[Programa Alícuota]
      V[(Bóveda wSOL<br/>PDA del fondo)]
      R[(SaleReceipt<br/>1 por pago)]
    end
    WEB[Next.js<br/>Vercel]

    T --> WEB
    I --> WEB
    WEB -- draw_advance / deposit / withdraw --> PR
    WEB -- crear tienda --> ON
    WEB -- firma de la tx --> RA
    WEB -- venta de demo --> SS
    SS -- webhook firmado --> W
    MP -- webhook firmado --> W
    ON -- approve_advance --> PR
    W -- record_sale --> PR
    PR --- V
    PR --- R
    W --> DB
    ON --> DB
    RA --> DB
    WEB -- lectura (RLS) --> DB
```

## Programa (`programs/alicuota`)

| Instrucción | Quién firma | Qué hace |
|---|---|---|
| `initialize_pool(oracle)` | admin | Crea el fondo (PDA `["pool", admin]`) y su bóveda; registra la llave del oráculo |
| `init_share_mint` | admin | Crea el token de participación (PDA `["shares", pool]`) |
| `deposit(amount)` / `withdraw(shares)` | inversor | Entra o sale del fondo al valor actual de la participación |
| `approve_advance(...)` | admin | Abre la línea de una tienda (PDA `["advance", pool, merchant]`) con cupo, máximo, crecimiento, comisión, alícuota y puntaje |
| `draw_advance(amount)` | tienda | Retira hasta su cupo disponible; suma la comisión a la deuda |
| `record_sale(payment_id, sale_amount)` | oráculo | Cobra la alícuota, sube el cupo, crea `SaleReceipt` (PDA `["sale", advance, payment_id]`) |
| `close_advance` / `set_oracle` | admin | Cierra una línea sin deuda / rota el oráculo |

**Valor del fondo (NAV)** = liquidez en la bóveda + (total colocado − total cobrado). La comisión se reconoce al retirar, así que el valor de la participación sube en cuanto una tienda usa su línea.

**Topes duros en el programa:** alícuota ≤ 50 %, comisión ≤ 30 %, crecimiento del cupo ≤ 50 % de cada venta, puntaje ≤ 100,0. Toda la aritmética usa `checked_*` y redondea a favor del fondo.

**Eventos:** `CreditLineOpened`, `AdvanceDrawn`, `SaleRecorded`, `AdvanceRepaid`, `InvestorDeposited`, `InvestorWithdrew`. La auditoría (`app/scripts/audit.mjs` y `/transparencia`) reconstruye el estado a partir de ellos.

**Pruebas:** 12 escenarios en LiteSVM (`cargo test`): flujo completo, retiros parciales, crecimiento hasta el máximo, duplicados, solo el oráculo registra, solo la tienda retira, sin liquidez, parámetros inválidos, la línea se recicla, cierre, falla atómica si el operador no tiene fondos y ganancia del inversor.

## Oráculo y backend (`supabase/functions`)

El programa no sabe de dónde viene una venta: solo acepta ventas firmadas por el oráculo. Cada medio de cobro es un **conector**. El primero implementado usa el formato de notificación de Mercado Pago (de ahí los nombres internos `mp-webhook` y `MP_*`); agregar Izipay, Niubiz, Culqi o Shopify es replicar la verificación de firma y la consulta del pago, sin tocar el programa.

`mp-webhook` procesa cada pago en este orden:

1. Verifica `x-signature` (HMAC-SHA256 del manifiesto `id;request-id;ts`), en tiempo constante.
2. Reserva el `mp_payment_id` en una columna UNIQUE: un duplicado responde 200 (para que el medio de cobro no reintente) y no toca la cadena.
3. Obtiene el pago: de la API del medio de cobro (hoy, la de Mercado Pago), o del cuerpo si `MP_MOCK=true` (ventas simuladas).
4. Venta aprobada → `record_sale` en Solana. Reembolsos y contracargos solo afectan el historial y el puntaje.
5. Guarda la venta y recalcula el puntaje. Si algo falla, libera el id para que el reintento se procese.

El puntaje (`_shared/risk.ts`) es una fórmula lineal fija, sin modelos opacos:

| Factor | Peso | Peor (0) | Mejor (1) |
|---|---|---|---|
| Volumen 30 días | 25 | S/ 2 000 | S/ 30 000 |
| Ventas por día | 15 | 1 | 12 |
| Estabilidad (coef. de variación semanal) | 15 | 0,5 | 0 |
| Tasa de reembolsos | 20 | 15 % | 2 % |
| Tasa de contracargos | 25 | 3 % | 0 % |

## Llaves

| Llave | Dónde vive | Para qué |
|---|---|---|
| Despliegue del programa | Solo en la máquina del equipo | Upgrade authority. Nunca va a un servidor |
| Admin del servidor | Secreto de Supabase | Abrir líneas (`approve_advance`) |
| Oráculo | Secreto de Supabase | Registrar ventas (`record_sale`) |
| Firma de webhooks | Secreto de Supabase | Verificar que el webhook viene del medio de cobro |

El navegador solo usa la `anon key` de Supabase, con RLS de solo lectura.
