/**
 * Fonte única do WhatsApp público do Canal do Brito.
 *
 * Todo CTA público (Assinar, rodapé, login/suporte) monta o destino
 * daqui — nunca número solto repetido em componente. Um placeholder
 * (ex.: 5511940759046) num CTA manda o cliente para o número errado;
 * o teste em src/lib/__tests__/whatsapp.test.ts trava este valor e
 * os destinos da página Assinar.
 */
export const WHATSAPP_NUMBER = "5511940759046";

export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;

export const waLink = (msg: string) =>
  `${WHATSAPP_URL}?text=${encodeURIComponent(msg)}`;
