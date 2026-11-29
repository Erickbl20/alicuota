# Economía de Alícuota

Todos los parámetros de esta página son los que usa el código hoy (`supabase/functions/_shared/risk.ts` y `onboard-store`). Los montos están en SOL de devnet con la tasa simbólica **1 SOL = US$ 500** y **US$ 1 = S/ 3,75**.

## Parámetros de la línea

| Puntaje | Cupo inicial | Cupo máximo | Alícuota por venta | Comisión al retirar | Crecimiento del cupo |
|---|---|---|---|---|---|
| ≥ 80 | hasta 3 SOL (US$ 1 500) | 9 SOL | 8 % | 5 % | +10 % de cada venta |
| 50 – 79,9 | hasta 1 SOL (US$ 500) | 3 SOL | 10 % | 5 % | +10 % de cada venta |
| < 50 | rechazada | — | — | — | — |

El cupo inicial es el menor entre el del nivel y el **30 % de las ventas mensuales** de la tienda (mínimo 0,1 SOL). Así una tienda pequeña con buen puntaje no recibe más de lo que puede devolver.

## Dos tiendas de ejemplo

| | Tienda "normal" | Tienda "buena" |
|---|---|---|
| Ventas al mes | S/ 15 000 (≈ 8 SOL) | S/ 30 000 (≈ 16 SOL) |
| Puntaje | 65 | 85 |
| Cupo inicial | 1 SOL | 3 SOL |
| Retira todo y debe | 1,05 SOL | 3,15 SOL |
| Devuelve al mes (alícuota) | 0,8 SOL | 1,28 SOL |
| Termina de pagar en | ≈ 6 semanas | ≈ 10 semanas |
| Cupo al terminar de pagar | ≈ 2 SOL | ≈ 7 SOL |

La tienda nunca paga más de 1,05 veces lo que retiró, tarde lo que tarde. Si un mes vende la mitad, paga la mitad ese mes.

## Rendimiento del inversor

El fondo gana el 5 % cada vez que un SOL prestado vuelve. Una aproximación conservadora:

```
rendimiento bruto anual ≈ comisión × (365 / días que dura una vuelta) × utilización del fondo
```

| Supuesto | Tienda normal | Tienda buena |
|---|---|---|
| Días por vuelta | ≈ 40 | ≈ 75 |
| Vueltas al año | ≈ 9 | ≈ 5 |
| Con 100 % del fondo prestado | ≈ 45 % | ≈ 24 % |
| Con 60 % del fondo prestado | ≈ 27 % | ≈ 15 % |

Es conservadora porque el capital vuelve de a poco con cada venta y puede volver a prestarse antes de que termine la vuelta. **No descuenta impagos**: ese es el riesgo del inversor, y en la demo el valor del fondo todavía no lo provisiona (ver "Qué sigue" en el README).

## Ingreso de Alícuota

En la demo, el 100 % de la comisión va al fondo. El modelo de producción reparte la comisión del 5 %:

| Destino | Puntos | Para qué |
|---|---|---|
| Inversores del fondo | 4 | Rendimiento |
| Alícuota (tarifa de protocolo) | 1 | Operación, oráculo, scoring, cumplimiento |

El ingreso de Alícuota es el 1 % de todo lo que retiran las tiendas. Como el cupo crece con las ventas, el volumen prestado crece solo con las tiendas que funcionan bien.

## Preguntas que nos harán

**"5 % en seis semanas es caro."** Es una comisión fija, no un interés: no crece si la tienda tarda más en pagar, no hay mora ni cuota fija. La alternativa real para estas tiendas suele ser no comprar inventario y perder ventas. Además el precio baja solo con el historial: cada venta mejora el puntaje.

**"¿Qué pasa si la tienda cambia de medio de cobro?"** Si el nuevo medio también está conectado, nada: Alícuota no depende de un procesador. Si deja de pasar ventas por un medio conectado, la alícuota deja de cobrarse y la línea queda con deuda: es un impago. El cupo inicial pequeño (≤ 30 % de un mes de ventas) limita la pérdida, y el cupo solo crece con ventas ya cobradas. Conectar varios medios por tienda reduce este riesgo.

**"¿Por qué no lo hace una pasarela de pagos sola?"** Puede hacerlo con su propio capital y su propio balance. Alícuota abre el lado del capital: la pasarela ofrece crédito a sus comercios sin arriesgar su balance, cualquiera puede financiar a las tiendas y todos ven en la cadena a quién se prestó, cuánto se cobró y cuánto vale su parte. Por eso las pasarelas son socias, no rivales.
