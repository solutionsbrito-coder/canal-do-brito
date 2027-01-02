/**
 * Apresentação do serviço (Assinar lote 4 — auditoria 02/01/2027).
 *
 * O dono copia a mensagem pronta no Admin › WhatsApp e cola para o
 * cliente manualmente — nada é disparado automaticamente. O link curto
 * /s/assinar?c=apresentacao passa pelo ShareRedirect, que grava a
 * atribuição unificada (cb:last_attribution) e emite landing_with_utm
 * com utm_campaign=share-assinar / utm_content=apresentacao; a contagem
 * de acessos aparece no próprio cartão do admin (7 dias) e no
 * Analytics. O slug "assinar" é resolvido em código (ShareRedirect),
 * sem depender de nenhum dado em produção.
 *
 * Só fatos decididos pelo dono: TV completa, teste grátis de 3 horas,
 * R$ 35/mês, 1 dispositivo por assinatura, sem fidelidade.
 */

/** utm_content do link de apresentação (tag ?c= do link curto). */
export const APRESENTACAO_CONTENT = "apresentacao";

/** utm_campaign gravada pelo ShareRedirect para o slug assinar. */
export const APRESENTACAO_CAMPAIGN = "share-assinar";

/** Link curto rastreado que abre a página /assinar. */
export function buildApresentacaoLink(siteUrl: string): string {
  const cleanBase = siteUrl.replace(/\/$/, "");
  return `${cleanBase}/s/assinar?c=${APRESENTACAO_CONTENT}`;
}

/** Mensagem pronta de apresentação, com o link rastreado no fim. */
export function buildApresentacaoMessage(siteUrl: string): string {
  return [
    "📺 *TV completa em um só lugar — Canal do Brito*",
    "",
    "Canais ao vivo, filmes, séries e esportes num app só.",
    "",
    "✅ Teste grátis de 3 horas antes de assinar",
    "✅ R$ 35/mês, sem fidelidade",
    "✅ Funciona em 1 dispositivo",
    "",
    "Veja como funciona e peça seu teste:",
    `👉 ${buildApresentacaoLink(siteUrl)}`,
  ].join("\n");
}
