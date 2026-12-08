# CLAUDE.md — Regras de trabalho

Este projeto é o **Em Itabira**: um mapa comunitário de comércios e prestadores de Itabira, MG. Ele foi adaptado do projeto Sabil (mapa de locais de oração); o `SPEC.md` ainda descreve o Sabil original — a adaptação para o Em Itabira está no plano do projeto (`PLANO_EXECUCAO.md`, na pasta do goal), não no SPEC.md.

## Sobre o dono do projeto
- Sabe HTML, CSS, Python e C#; é novo em TypeScript/React/Next.js. Explique de forma curta e clara. Ao usar um conceito novo, diga em uma frase o que ele é.
- Fale com ele em **português**. Código, nomes de variáveis, mensagens de commit e comentários de código em **inglês**.

## Como trabalhar
- Aplique as fases do plano **em ordem**. Ao terminar uma fase, **pare** e escreva:
  1. O que você fez (lista curta)
  2. Como ele testa passo a passo (qual comando, qual página, o que observar)
  3. Perguntas em aberto, se houver
  Depois aguarde a aprovação dele.
- Se uma decisão conflitar com o plano ou não estiver nele, pergunte antes. Depois de decidir, atualize o plano.
- Nunca viole os princípios: sem anúncios, sem SDK de rastreamento/analítica, localização não é guardada no servidor.

## Regras técnicas
- Gerenciador de pacotes: `pnpm`. Antes de adicionar uma dependência nova, diga o motivo.
- TypeScript `strict`. Não use `any`.
- Next.js com **exportação estática** (`output: 'export'`). Rotas de API, Server Actions, middleware e ISR são **proibidos**. O que precisa de servidor vai para Supabase Edge Function ou RPC. Alvo no plano gratuito: Vercel + Supabase Free. Se uma sugestão exigir um serviço pago, pergunte antes.
- Mudanças no banco só por migration em `supabase/migrations/`. RLS ligado em todas as tabelas.
- Nada de texto fixo na interface. Todos os textos ficam em `messages/{pt-BR,fr,tr,en}.json`, e os quatro idiomas sempre completos.
- Use propriedades lógicas no CSS (`ms-*`, `me-*`, `ps-*`, `pe-*`), não esquerda/direita.
- Chaves secretas só em `.env.local`. `SUPABASE_SERVICE_ROLE_KEY` nunca entra no código do cliente.
- Escreva teste para cada funcionalidade: Vitest para lógica, Playwright para fluxos de usuário (incluindo visão mobile).
- Antes do commit, isto deve passar: `pnpm lint && pnpm typecheck && pnpm test`.

## Comandos
- `pnpm dev`: servidor de desenvolvimento
- `pnpm test` / `pnpm test:e2e`: testes
- `pnpm lint`, `pnpm typecheck`
- `pnpm supabase start` / `pnpm supabase db reset`: banco local (com dados do seed)
