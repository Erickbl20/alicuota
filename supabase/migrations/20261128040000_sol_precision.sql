-- El fondo opera en SOL (9 decimales). Las columnas heredadas del MVP en USDC tenian 6 decimales
-- y truncaban lamports (p. ej. 0,021333334 SOL se guardaba como 0,021333).
alter table public.payments alter column retained_usdc type numeric(20, 9);
alter table public.stores alter column credit_limit_usdc type numeric(20, 9);
comment on column public.payments.retained_usdc is 'Alicuota retenida en el token del fondo (SOL desde el MVP en SOL; 9 decimales). Nombre heredado.';
comment on column public.stores.credit_limit_usdc is 'Cupo inicial en el token del fondo (SOL). Nombre heredado.';
