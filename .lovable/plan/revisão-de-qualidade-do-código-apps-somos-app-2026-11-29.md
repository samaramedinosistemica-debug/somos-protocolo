# Revisão de qualidade do código — apps/somos-app

## O que a leitura encontrou

- O app tem poucos comentários (cerca de 22 em `src/` e `tests/`). Não há TODO, FIXME, "corrigido", "fix", "bug resolvido" nem menções à IA.
- A maioria documenta regras de segurança e de\ integração e será mantida.
- Os problemas reais estão na padronização: comentários em português e inglês misturados, divisórias decorativas, um nome de tipo enganoso e mensagens de erro em dois idiomas.

## Alterações propostas (somente apps/somos-app/)

1. `src/solana/anchorClient.ts`: trocar as duas divisórias `// =====` ("BORSH & ANCHOR HELPERS (WEB3.JS PURO)" e "INSTRUÇÕES ON-CHAIN") por um único comentário de seção curto em inglês, ou removê-las se a separação já estiver clara pelos nomes das funções.
2. `src/solana/walletConfig.tsx`: traduzir o comentário sobre o Wallet Standard para inglês e manter o sentido.
3. `src/index.css`: tirar "limpo" do comentário ("Ajuste limpo do botão...") e escrever só a finalidade, em inglês.
4. `src/solana/accounts.ts`: renomear o tipo interno `ProgramAccountFixture` para `RawProgramAccount`. Ele é usado em código de produção, e "Fixture" dá a entender que se trata de um dado de teste. O tipo é usado só neste arquivo (3 ocorrências) e a mudança não afeta o funcionamento.
5. `tests/transactionLifecycle.test.ts:9`: remover o comentário no fim da linha, porque ele repete o aviso do arquivo de que não há envio pela rede. Só aplico se o arquivo já tiver esse aviso no topo; se não tiver, o comentário fica.

## Comentários preservados (regras de segurança e integração)

- `DigitalTwinLock.tsx` 30–31 e 42, `App.tsx` 109 e `AdminDashboard.tsx` 141–142: a fechadura só abre por autorização autenticada do Relay, e `access_logs` serve apenas de histórico.
- `lockState.ts`: o contrato `RelayAuthorization`, que nenhuma fonte publica ainda.
- `anchorClient.ts` 68 e 196: eventos só de desbloqueio, e uma resposta com falha nunca é marcada como enviada.
- `unlockRecovery.ts` 11 e 28: nunca repetir sem verificação, e exigir expiração confirmada.
- `useWalletQuery.ts` 18 e `walletRequests.ts` 1: dados da carteira anterior nunca aparecem.
- `validation.ts` 79: arredondamento igual ao do contrato (u128 e truncamento).
- `UserPassView.tsx` 43 e os avisos de testes sem rede.

## Fora do escopo

- Nenhuma mudança em programs/, services/, firmware/, IDL, regras, textos da interface ou estrutura.
- Não vou refatorar nomes que já seguem um padrão consistente.

## Verificação

- Rodar `bun test` em apps/somos-app e confirmar que os 66 testes continuam passando.
- Rodar a compilação de produção da raiz (`bun run build`) e ler o log de build da plataforma.
- No relatório final: número de comentários removidos ou ajustados, a lista dos preservados, o nome corrigido, os arquivos modificados e os resultados.

## Ideias opcionais (não incluídas)

- As mensagens de erro mostradas ao usuário misturam português (por exemplo, "Transferência bloqueada...") e inglês (por exemplo, "Percentages must total exactly 100%"). Padronizar em um idioma melhora a consistência, mas muda textos visíveis, então só faço se você aprovar.