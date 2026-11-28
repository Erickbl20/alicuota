use anchor_lang::prelude::*;

#[constant]
pub const POOL_SEED: &[u8] = b"pool";

#[constant]
pub const VAULT_SEED: &[u8] = b"vault";

#[constant]
pub const ADVANCE_SEED: &[u8] = b"advance";

#[constant]
pub const SALE_SEED: &[u8] = b"sale";

/// Mint del token de participacion del fondo (comprobante de los inversores).
#[constant]
pub const SHARES_SEED: &[u8] = b"shares";

/// Decimales del token de participacion (igual que USDC).
pub const USDC_DECIMALS: u8 = 6;

/// Denominador de puntos basicos: 10_000 bps = 100 %.
pub const BPS_DENOMINATOR: u64 = 10_000;

/// Retencion maxima por venta (50 %).
pub const MAX_RETENTION_BPS: u16 = 5_000;

/// Comision maxima sobre el capital adelantado (30 %).
pub const MAX_FEE_BPS: u16 = 3_000;

/// Crecimiento maximo del cupo por pago (50 % del monto del pago).
pub const MAX_GROWTH_BPS: u16 = 5_000;

/// Puntaje de riesgo maximo (100.0 expresado en decimas).
pub const MAX_RISK_SCORE: u16 = 1_000;
