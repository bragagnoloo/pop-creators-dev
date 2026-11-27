// =============================================================================
// API da Hotmart (Developers) — hoje só o cancelamento de assinatura.
//
// Usado quando um assinante compra o Acesso Vitalício: a assinatura recorrente
// antiga seguiria cobrando todo mês. Credenciais em Hotmart → Ferramentas →
// Credenciais Hotmart (HOTMART_CLIENT_ID, HOTMART_CLIENT_SECRET, HOTMART_BASIC).
// Sem elas, devolve 'not_configured' e quem chama avisa o comprador.
// =============================================================================

const TOKEN_URL  = 'https://api-sec-vlc.hotmart.com/security/oauth/token';
const CANCEL_URL = 'https://developers.hotmart.com/payments/api/v1/subscriptions/cancel';

export type CancelResult = 'cancelled' | 'not_configured' | 'failed';

async function getAccessToken(): Promise<string | null> {
  const id     = process.env.HOTMART_CLIENT_ID;
  const secret = process.env.HOTMART_CLIENT_SECRET;
  const basic  = process.env.HOTMART_BASIC;
  if (!id || !secret || !basic) return null;

  const qs  = new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret });
  const res = await fetch(`${TOKEN_URL}?${qs}`, {
    method:  'POST',
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const json = await res.json() as { access_token?: string };
  if (!json.access_token) throw new Error('token sem access_token');
  return json.access_token;
}

/** Cancela a renovação da assinatura. Nunca lança. */
export async function cancelHotmartSubscription(subscriberCode: string): Promise<CancelResult> {
  try {
    const token = await getAccessToken();
    if (!token) return 'not_configured';

    const res = await fetch(CANCEL_URL, {
      method:  'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body:    JSON.stringify({ subscriber_code: [subscriberCode], send_mail: false }),
    });
    if (!res.ok) {
      console.error('[hotmart-api] cancelamento falhou', subscriberCode, res.status, await res.text().catch(() => ''));
      return 'failed';
    }
    return 'cancelled';
  } catch (err) {
    console.error('[hotmart-api] cancelamento falhou', subscriberCode, err);
    return 'failed';
  }
}
