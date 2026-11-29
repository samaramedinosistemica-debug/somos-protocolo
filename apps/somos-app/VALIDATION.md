# Primeira etapa da validação — Integrante 2

## Escopo
Somente `apps/somos-app/`. Contratos, IDL, Relay Worker e firmware não foram alterados. Nenhuma transação foi enviada para uma rede real.

## Correções
- Program ID alternativo bloqueado, inclusive se executável; Devnet e executabilidade são verificadas antes de leituras/envios.
- Consultas isoladas por identidade e geração; desconexão e A/B/A não restauram dados antigos. Telas locais são remontadas na troca de carteira. Solicitação pendente permanece protegida globalmente.
- Valores financeiros em bigint lamports, intervalos u64, percentuais inteiros e soma de 10.000 bps. Cálculo segue multiplicação u128/divisão inteira do contrato, com resto na tesouraria.
- Datas em Unix UTC segundos; emissão usa tempo confirmado da blockchain e falha se ele não estiver disponível. Exibição de validade em UTC. Antes de assinar desbloqueio/transferência, o passe é relido e validado com horário da blockchain.
- Histórico calculado é identificado como estimativa, não prova de pagamento. Valores reais não são arredondados para quatro casas.
- Timeout do Relay de 30 segundos. Verificação manual consulta assinatura e passe finalizados; estado incerto mantém bloqueio. Passe consumido não pode ser repetido. Nenhuma recuperação envia transação automaticamente.
- Preparação, envio, confirmação blockchain, espera do Relay, autorização, OPEN e falha/timeout têm estados distintos. Pulso de OPEN dura cinco segundos e só sucede autorização válida fornecida por integração confiável, ainda ausente.

## Evidências
- `bun test`: **48 aprovados, 0 falhas**, em 7 arquivos; 156 verificações.
- Integração do hook no navegador: **4 verificações aprovadas** — conexão, troca, desconexão com resposta atrasada, A/B/A fora de ordem. Identidades e consultas simuladas; nenhuma carteira real conectada.
- Preview: LOCKED → aguardando Relay → timeout real de 30 segundos → recuperação MOCK manual → LOCKED. Botão de repetição bloqueado enquanto pendente. Nenhum OPEN; nenhum erro de página no roteiro.
- ON-CHAIN sem carteira: estado desconectado verificado. Configuração incorreta injetada somente no navegador de teste: mensagem de bloqueio visível, LOCKED e largura de página 390px em viewport de 390px.
- Compilação automática da plataforma: `build OK` após as correções. Não equivale a uma execução independente do comando de produção.

## Reprodução
- Unitários: executar `bun test` em `apps/somos-app/`.
- Integração de consultas no Vite local: importar `/tests/walletQuery.browser.tsx` no navegador de teste e executar `runWalletQueryChecks()`.
- Timeout: em MOCK, iniciar solicitação, esperar 30 segundos, confirmar LOCKED e repetição bloqueada; encerrar solicitação MOCK manualmente e confirmar disponibilidade de nova simulação.

## Pendências
- Compilação de produção separada não foi executada nesta sessão; a verificação disponível foi a automática da plataforma. Para validação independente no ambiente oficial, executar `bun run build` em `apps/somos-app/`.
- Relay: canal autenticado, verificação de origem, expiração/antirreplay, confirmação física e recuperação de acesso pago sem abertura. `relayAuthorization` continua null; `access_logs` não autoriza OPEN.
- Responsável on-chain: testes posteriores com assinaturas reais e confirmação da versão implantada. Não fazem parte desta etapa sem transações reais.
