# SOMOS App — Integrante 2

Frontend Vite + React 18 + TypeScript + Tailwind 3 para Mobile PWA, Admin e Digital Twin.

## Modos

- `VITE_USE_MOCK=true` (padrão): demonstração explicitamente identificada como MOCK. Não cria transações, passes, espaços, transferências ou aberturas reais.
- `VITE_USE_MOCK=false`: usa contas e instruções reais na Solana Devnet.

Configuração:

```bash
VITE_USE_MOCK=false
VITE_SOLANA_RPC=https://api.devnet.solana.com
# Opcional: o padrão é o declare_id! do contrato Rust.
VITE_PROGRAM_ID=uGht7zoeHH25mRhQynGCq1KKBHkAvYWDZGXvjaVCYQb
```

O frontend verifica o genesis hash da Devnet e exige que o Program ID seja uma conta executável antes de ler ou enviar instruções. O System Program nunca é aceito como substituto do contrato. Links do Solscan usam `cluster=devnet`.

## Dados on-chain

- `AccessPass`: decodificação Borsh com `SHA256("account:AccessPass")[0..8]`; filtra pelo `holderPubkey` da carteira conectada.
- `SpaceConfig`: resolvido por `AccessPass.spacePubkey`; o Admin lista espaços cujo `ownerPubkey` é a carteira conectada.
- O contrato não possui nome legível de espaço. A interface mostra `spaceId`; não inventa `space_name`.
- `transfer_pass`: exige passe real, destinatário válido e diferente do holder, assinatura e confirmação. A lista é atualizada após a confirmação.
- `unlock_and_split`: usa os PDAs e as carteiras/percentuais lidos do `SpaceConfig`; não substitui owner/provider/treasury pela carteira conectada.

## Digital Twin / dependência do Relay Worker

`access_logs` é somente histórico. Nem transação confirmada nem evento local abre a fechadura.

A integração real ainda depende do integrante do Relay Worker publicar uma autorização **autenticada**, com transporte e nome de evento acordados. O contrato mínimo preparado no frontend é:

```ts
{
  id: string;       // identificador único da autorização
  deviceId: string; // deve corresponder ao dispositivo da transação
  txSig: string;    // deve corresponder à transação Solana confirmada
}
```

O ponto de integração está em `AdminDashboard.tsx`, na propriedade `relayAuthorization`, atualmente `null`. Uma autorização válida em ON-CHAIN produz OPEN por 5 segundos e retorna a LOCKED. Não existe evento compatível no Relay Worker neste checkout.

## PWA

O manifesto, ícones 192/512 e instalador estão incluídos. O service worker é registrado apenas em build de produção. Ele não intercepta POST, RPC Solana, carteira, Relay, Realtime ou tráfego cross-origin; apenas o shell e recursos estáticos same-origin usam cache.

## Testes

```bash
bun test
```

Os testes cobrem leitura Anchor, filtro por holder, validade/status, instrução `transfer_pass`, destinatário, split 70/25/5 e soma 100%, Devnet/Program ID, e a transição LOCKED → AGUARDANDO → OPEN → LOCKED do Digital Twin.
