# Banco de dados — baseline e migrations


## O que é o baseline

`schema/0000_baseline.sql` é uma **foto fiel do banco de produção**
(Supabase, projeto `canal-do-brito`, ref `fnubytvuudrwelwdawqs`) tirada em
01/01/2027 por extração somente-leitura dos catálogos do Postgres:
extensões, tipos, sequences, tabelas, constraints, índices, views,
funções/RPCs com corpo, triggers, RLS + policies, grants, buckets de
storage e jobs do pg_cron.

Ele existe porque o schema nasceu fora do repositório (era Lovable) e as
5 migrations Drizzle em `drizzle/migrations/` cobrem só uma fração dele.
Sem esta foto, auditar RLS por código, escrever rollback confiável ou
recriar o ambiente era impossível — o bug `unaccent` de 29/12/2026 só foi
diagnosticado ao vivo por isso.

**O baseline NÃO é uma migration para aplicar em produção.** Ele descreve
o que já existe lá. Serve para: auditoria, diff antes de qualquer mudança,
rollback de itens futuros e recriação de ambiente do zero.

## Regras daqui em diante

1. **Mudança nova no banco = migration numerada nova** em `supabase/schema/`
   (`0001_...sql`, `0002_...sql`, …), nunca edição do baseline. O baseline
   só é refeito se um dia decidirmos tirar uma foto nova (e aí vira outro
   arquivo datado, sem apagar este).
2. **Aplicação sempre manual, com autorização do dono por item.** Nada de
   aplicar migration automaticamente em merge/deploy. Antes de aplicar:
   comando exato, o que muda, risco, verificação funcional e plano de
   falha apresentados — depois esperar a palavra do dono.
3. **Um item por vez.** Cada migration corresponde a um item autorizado
   (ex.: E3 republicar atômico, E4 UNIQUE tmdb), com o SQL de rollback
   registrado no próprio arquivo ou no PR.
4. **Segredo nunca entra no repo.** Valores de settings, chaves, tokens e
   connection strings ficam fora. Se um objeto do banco contiver segredo
   embutido (ex.: comando de job cron com URL/chave), o baseline registra
   o objeto **mascarado** e a máscara é listada abaixo.

## Máscaras aplicadas na extração

| Objeto | O que foi mascarado | Motivo |
|---|---|---|
| Job cron `send-push-notifications-every-5-min` (*/5) | comando inteiro | contém referência externa/segredo (URL/chave) |
| Job cron `activate-scheduled-every-15-min` (*/15) | comando inteiro | contém referência externa/segredo (URL/chave) |

A extração já mascara automaticamente qualquer job do pg_cron cujo comando
contenha `http`, `key`, `token`, `secret`, `password`, `authorization` ou
`bearer` (registra nome, agendamento e ativo; o comando real se recria
manualmente a partir do painel). Qualquer outra máscara feita na revisão
manual entra nesta tabela.

## Recriar o ambiente a partir do baseline

Num projeto Supabase novo: rodar `0000_baseline.sql` no SQL Editor. As
extensões `pg_cron`/`supabase_vault` e os schemas gerenciados
(`auth`, `storage`, `vault`, `cron`…) já vêm no projeto; o baseline só
cria o que é nosso. Num Postgres comum (prova local), extensões
específicas do Supabase podem não aplicar — isso é esperado e fica
documentado no PR, não é defeito do baseline.

Dados **não** fazem parte do baseline: só estrutura. Backup de dados é
outro processo (dump do dono), fora deste diretório.

## Relação com `drizzle/migrations/`

As migrations Drizzle 0000–0004 são históricas (era Lovable) e continuam
no repo como registro. A fonte de verdade da estrutura a partir de
2027-01 é este diretório: baseline + migrations numeradas.
