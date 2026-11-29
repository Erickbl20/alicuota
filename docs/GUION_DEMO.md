# Guion de demo (5 minutos)

Preparación: Phantom en **Devnet** con algo de SOL de prueba ([faucet.solana.com](https://faucet.solana.com)). Abrir https://alicuota.vercel.app.

## 1. El problema (30 s)

"Una tienda que vende por internet en Perú cobra todos los días con su pasarela, su tienda online o su POS, pero paga el inventario antes de venderlo. El banco le pide garantías y una cuota fija. Sus ventas, que son la mejor prueba de que puede pagar, no cuentan."

## 2. El inversor pone el capital (45 s) · `/inversor`

- Depositar SOL en el fondo y aprobar en Phantom.
- Mostrar las participaciones recibidas y su valor.
- "El dinero queda en una bóveda que controla el programa, no nosotros."

## 3. La tienda llega (1 min) · `/tienda` → Crear mi tienda

- Crear una tienda con perfil **buena**: aparece el puntaje y sus cinco factores.
- La línea se abre on-chain: cupo, alícuota y el puntaje grabado en la cuenta.
- (Opcional) Crear una con perfil **mala**: se rechaza. "No le prestamos a quien no puede pagar."

## 4. Retirar y vender (1 min 30 s) · `/tienda`

- Retirar una parte del cupo: el SOL llega a la wallet de la tienda; la deuda incluye la comisión del 5 %.
- Simular 3–4 ventas: cada una baja la deuda (la alícuota) y **sube el cupo**. Abrir la transacción en el explorador para mostrar el recibo `SaleReceipt`.
- "La tienda no hizo nada. Vendió, y el crédito se pagó solo."

## 5. Intentar hacer trampa (45 s) · `/tienda`

- **Pago repetido** → rechazado por duplicado.
- **Firma falsa** → rechazado (401).
- "Tres capas: firma del webhook, registro único en la base de datos y un recibo por pago en Solana. Aunque alguien saltara el servidor, la cadena no deja cobrar dos veces."

## 6. Transparencia (30 s) · `/transparencia`

- El valor del fondo recalculado desde la cadena, cuadrado **al lamport** con la suma de todas las líneas.
- Volver a `/inversor`: la participación vale más que al depositar. "Esa diferencia es la comisión que pagó la tienda."

## Cierre (15 s)

"Alícuota convierte el flujo de ventas de una tienda en crédito, cobre con lo que cobre, y deja que cualquiera lo financie con reglas públicas. Hoy en devnet con ventas simuladas por el mismo camino verificado que usa un conector real. El primer conector real será el que elija nuestro socio piloto."

## Si algo falla en vivo

| Síntoma | Qué hacer |
|---|---|
| "Blockhash not found" / transacción vencida | Reintentar y aprobar en Phantom sin demorar |
| Sin SOL de devnet | Usar `/demo` (tres tiendas de ejemplo, sin wallet) |
| La red está lenta | Mostrar `/transparencia` y transacciones previas en el explorador |
