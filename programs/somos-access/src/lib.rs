use anchor_lang::prelude::*;
use anchor_lang::system_program;

// No Solana Playground, esse ID é atualizado automaticamente ao dar Build/Deploy.
declare_id!("uGht7zoeHH25mRhQynGCq1KKBHkAvYWDZGXvjaVCYQb");

#[program]
pub mod somos_access {
    use super::*;

    /// 1. Cadastra um espaço físico e trava on-chain a regra de split (soma == 10.000 bps)
    pub fn create_space(
        ctx: Context<CreateSpace>,
        space_id: String,
        device_id: String,
        price_lamports: u64,
        provider_bps: u16,
        owner_bps: u16,
        treasury_bps: u16,
    ) -> Result<()> {
        require!(space_id.len() <= 32, SomosError::StringTooLong);
        require!(device_id.len() <= 32, SomosError::StringTooLong);

        let total_bps: u32 = (provider_bps as u32)
            + (owner_bps as u32)
            + (treasury_bps as u32);
        require!(total_bps == 10_000, SomosError::InvalidSplitConfig);

        let space = &mut ctx.accounts.space_config;
        space.owner_pubkey = ctx.accounts.owner.key();
        space.provider_pubkey = ctx.accounts.provider_wallet.key();
        space.treasury_pubkey = ctx.accounts.treasury_wallet.key();
        space.provider_bps = provider_bps;
        space.owner_bps = owner_bps;
        space.treasury_bps = treasury_bps;
        space.price_lamports = price_lamports;
        space.space_id = space_id;
        space.device_id = device_id;
        space.is_active = true;
        space.bump = ctx.bumps.space_config;

        Ok(())
    }

    /// 2. Emite uma credencial programável (AccessPass PDA) com janela de tempo rígida
    pub fn mint_pass(
        ctx: Context<MintPass>,
        pass_id: String,
        valid_from: i64,
        valid_until: i64,
        transferable: bool,
    ) -> Result<()> {
        require!(pass_id.len() <= 32, SomosError::StringTooLong);
        require!(valid_from < valid_until, SomosError::InvalidTimeWindow);
        require!(ctx.accounts.space_config.is_active, SomosError::SpaceInactive);

        let pass = &mut ctx.accounts.access_pass;
        pass.space_pubkey = ctx.accounts.space_config.key();
        pass.holder_pubkey = ctx.accounts.holder.key();
        pass.pass_id = pass_id;
        pass.valid_from = valid_from;
        pass.valid_until = valid_until;
        pass.is_used = false;
        pass.transferable = transferable;
        pass.bump = ctx.bumps.access_pass;

        Ok(())
    }

    /// 3. Transferência P2P do passe (mercado secundário sem intermediários)
    pub fn transfer_pass(ctx: Context<TransferPass>) -> Result<()> {
        let pass = &mut ctx.accounts.access_pass;
        let now = Clock::get()?.unix_timestamp;

        require!(pass.transferable, SomosError::PassNotTransferable);
        require!(!pass.is_used, SomosError::PassAlreadyUsed);
        require!(now <= pass.valid_until, SomosError::PassExpired);

        pass.holder_pubkey = ctx.accounts.new_holder.key();
        Ok(())
    }

    /// 4. Instrução Central: Valida posse + Clock Sysvar, faz Split Atômico via CPI e emite ProofOfPresenceEvent
    pub fn unlock_and_split(ctx: Context<UnlockAndSplit>) -> Result<()> {
        let space = &ctx.accounts.space_config;
        let pass = &mut ctx.accounts.access_pass;
        let now = Clock::get()?.unix_timestamp;

        require!(space.is_active, SomosError::SpaceInactive);
        require!(!pass.is_used, SomosError::PassAlreadyUsed);
        require!(
            ctx.accounts.holder.key() == pass.holder_pubkey,
            SomosError::UnauthorizedHolder
        );
        require!(now >= pass.valid_from, SomosError::PassNotYetValid);
        require!(now <= pass.valid_until, SomosError::PassExpired);

        // Cálculo seguro em u128 (zero overflow e zero perda de lamports por arredondamento)
        let total = space.price_lamports as u128;
        let provider_share = ((total * space.provider_bps as u128) / 10_000) as u64;
        let owner_share = ((total * space.owner_bps as u128) / 10_000) as u64;
        let treasury_share = space
            .price_lamports
            .checked_sub(provider_share)
            .and_then(|v| v.checked_sub(owner_share))
            .ok_or(SomosError::MathOverflow)?;

        // Split Atômico via CPI (se qualquer transferência falhar, tudo sofre rollback)
        if provider_share > 0 {
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.holder.to_account_info(),
                        to: ctx.accounts.provider_wallet.to_account_info(),
                    },
                ),
                provider_share,
            )?;
        }

        if owner_share > 0 {
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.holder.to_account_info(),
                        to: ctx.accounts.owner_wallet.to_account_info(),
                    },
                ),
                owner_share,
            )?;
        }

        if treasury_share > 0 {
            system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.holder.to_account_info(),
                        to: ctx.accounts.treasury_wallet.to_account_info(),
                    },
                ),
                treasury_share,
            )?;
        }

        // Sela o passe contra double-spend e dispara o evento que acorda o Relay Worker
        pass.is_used = true;

        emit!(ProofOfPresenceEvent {
            space_pubkey: space.key(),
            device_id: space.device_id.clone(),
            holder_pubkey: ctx.accounts.holder.key(),
            timestamp: now,
            amount_total: space.price_lamports,
            provider_share,
            owner_share,
            treasury_share,
        });

        Ok(())
    }
}

// =========================
// CONTEXTOS DE CONTAS
// =========================

#[derive(Accounts)]
#[instruction(space_id: String)]
pub struct CreateSpace<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        init,
        payer = owner,
        space = SpaceConfig::LEN,
        seeds = [b"space", owner.key().as_ref(), space_id.as_bytes()],
        bump
    )]
    pub space_config: Account<'info, SpaceConfig>,

    /// CHECK: Carteira recebedora do profissional (terapeuta/instrutor)
    pub provider_wallet: UncheckedAccount<'info>,

    /// CHECK: Carteira recebedora da tesouraria do SOMOS Protocol
    pub treasury_wallet: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(pass_id: String)]
pub struct MintPass<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        has_one = owner_pubkey @ SomosError::UnauthorizedHolder
    )]
    pub space_config: Account<'info, SpaceConfig>,

    /// CHECK: Apenas usado para validar has_one com owner
    #[account(address = owner.key())]
    pub owner_pubkey: UncheckedAccount<'info>,

    /// CHECK: Carteira do portador inicial do passe
    pub holder: UncheckedAccount<'info>,

    #[account(
        init,
        payer = owner,
        space = AccessPass::LEN,
        seeds = [b"pass", space_config.key().as_ref(), pass_id.as_bytes()],
        bump
    )]
    pub access_pass: Account<'info, AccessPass>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct TransferPass<'info> {
    pub holder: Signer<'info>,

    /// CHECK: Nova carteira que receberá o passe
    pub new_holder: UncheckedAccount<'info>,

    #[account(
        mut,
        constraint = access_pass.holder_pubkey == holder.key() @ SomosError::UnauthorizedHolder
    )]
    pub access_pass: Account<'info, AccessPass>,
}

#[derive(Accounts)]
pub struct UnlockAndSplit<'info> {
    #[account(mut)]
    pub holder: Signer<'info>,

    pub space_config: Account<'info, SpaceConfig>,

    #[account(
        mut,
        constraint = access_pass.space_pubkey == space_config.key() @ SomosError::InvalidSpaceForPass
    )]
    pub access_pass: Account<'info, AccessPass>,

    /// CHECK: Validado contra space_config.provider_pubkey
    #[account(
        mut,
        constraint = provider_wallet.key() == space_config.provider_pubkey @ SomosError::InvalidSplitWallet
    )]
    pub provider_wallet: UncheckedAccount<'info>,

    /// CHECK: Validado contra space_config.owner_pubkey
    #[account(
        mut,
        constraint = owner_wallet.key() == space_config.owner_pubkey @ SomosError::InvalidSplitWallet
    )]
    pub owner_wallet: UncheckedAccount<'info>,

    /// CHECK: Validado contra space_config.treasury_pubkey
    #[account(
        mut,
        constraint = treasury_wallet.key() == space_config.treasury_pubkey @ SomosError::InvalidSplitWallet
    )]
    pub treasury_wallet: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

// =========================
// ESTADO ON-CHAIN (PDAs)
// =========================

#[account]
pub struct SpaceConfig {
    pub owner_pubkey: Pubkey,    // 32
    pub provider_pubkey: Pubkey, // 32
    pub treasury_pubkey: Pubkey, // 32
    pub provider_bps: u16,       // 2
    pub owner_bps: u16,          // 2
    pub treasury_bps: u16,       // 2
    pub price_lamports: u64,     // 8
    pub space_id: String,        // 4 + 32
    pub device_id: String,       // 4 + 32
    pub is_active: bool,         // 1
    pub bump: u8,                // 1
}

impl SpaceConfig {
    pub const LEN: usize = 8 + 32 + 32 + 32 + 2 + 2 + 2 + 8 + (4 + 32) + (4 + 32) + 1 + 1;
}

#[account]
pub struct AccessPass {
    pub space_pubkey: Pubkey,  // 32
    pub holder_pubkey: Pubkey, // 32
    pub pass_id: String,       // 4 + 32
    pub valid_from: i64,       // 8
    pub valid_until: i64,      // 8
    pub is_used: bool,         // 1
    pub transferable: bool,    // 1
    pub bump: u8,              // 1
}

impl AccessPass {
    pub const LEN: usize = 8 + 32 + 32 + (4 + 32) + 8 + 8 + 1 + 1 + 1;
}

// =========================
// EVENTO & ERROS CUSTOMIZADOS
// =========================

#[event]
pub struct ProofOfPresenceEvent {
    pub space_pubkey: Pubkey,
    pub device_id: String,
    pub holder_pubkey: Pubkey,
    pub timestamp: i64,
    pub amount_total: u64,
    pub provider_share: u64,
    pub owner_share: u64,
    pub treasury_share: u64,
}

#[error_code]
pub enum SomosError {
    #[msg("Split basis points must sum to exactly 10,000 (100%).")]
    InvalidSplitConfig,
    #[msg("valid_from must be strictly earlier than valid_until.")]
    InvalidTimeWindow,
    #[msg("Signer is not the authorized holder of this pass.")]
    UnauthorizedHolder,
    #[msg("Pass is not valid yet according to Solana Clock Sysvar.")]
    PassNotYetValid,
    #[msg("Pass has expired according to Solana Clock Sysvar.")]
    PassExpired,
    #[msg("Pass has already been used (double-spend prevented).")]
    PassAlreadyUsed,
    #[msg("This pass is non-transferable.")]
    PassNotTransferable,
    #[msg("Target physical space is currently inactive.")]
    SpaceInactive,
    #[msg("Access pass does not belong to this space.")]
    InvalidSpaceForPass,
    #[msg("Provided split wallet does not match SpaceConfig.")]
    InvalidSplitWallet,
    #[msg("String exceeds maximum length of 32 bytes.")]
    StringTooLong,
    #[msg("Arithmetic overflow during split calculation.")]
    MathOverflow,
}