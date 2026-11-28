use anchor_lang::prelude::*;

#[event]
pub struct CreditLineOpened {
    pub advance: Pubkey,
    pub merchant: Pubkey,
    pub credit_limit: u64,
    pub max_credit_limit: u64,
    pub retention_bps: u16,
    pub risk_score: u16,
}

#[event]
pub struct AdvanceDrawn {
    pub advance: Pubkey,
    pub merchant: Pubkey,
    pub amount: u64,
    pub fee: u64,
    pub outstanding: u64,
}

#[event]
pub struct SaleRecorded {
    pub advance: Pubkey,
    pub payment_id: u64,
    pub sale_amount: u64,
    pub retained: u64,
    pub repaid: u64,
    pub outstanding: u64,
    pub credit_limit: u64,
}

#[event]
pub struct AdvanceRepaid {
    pub advance: Pubkey,
    pub merchant: Pubkey,
    pub total_repaid: u64,
    pub sales_count: u32,
}
