# SOMOS Protocol

Monorepo do SOMOS Protocol. A plataforma controla o acesso a espaços físicos com passes registrados na blockchain Solana (Devnet).

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `apps/somos-app` | Aplicação web (Vite, React, TypeScript, Tailwind), com as telas de usuário, administração e Digital Twin da fechadura |
| `packages/shared-idl` | IDL compartilhado do programa on-chain |
| `programs/somos-access` | Programa Solana (Anchor) |
| `services/relay-worker` | Serviço que leva os eventos on-chain até o dispositivo |
| `firmware/esp32-smartlock` | Firmware da fechadura (ESP32) |
| `docs` | Documentação do projeto |

## Desenvolvimento do app

```sh
bun install
bun run dev      # servidor local na porta 8080
bun run build    # build de produção em dist/
```

Testes do app:

```sh
cd apps/somos-app
bun test
```
