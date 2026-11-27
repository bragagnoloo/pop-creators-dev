import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { PLANS, LIFETIME_EXPIRES_AT } from '@/services/subscriptions';
import { cancelHotmartSubscription } from '@/lib/hotmart-api';
import type { FounderOldSubscription } from '@/emails/founder-welcome';
import { sendCAPIEvents, sha256, digitsOnly } from '@/lib/meta-capi';
import {
  ensurePurchaseAccount, markUnconfirmedForAccess, syncPurchaseRecord, sendAccessEmail,
  sendLeadToMktarmy, alertStuckSale, needsFirstAccess, isUnconfirmedSignup, accessVariant,
  type Buyer,
} from '@/lib/purchase-access';
import { resolvePlan } from '@/lib/hotmart-plan';
import { isRecAnnualPlan, recNextCharge, recExpiresAt, recordRecPayment } from '@/lib/rec-annual';
import type { User } from '@supabase/supabase-js';
import type { PlanId } from '@/types';

// =============================================================================
// Webhook Hotmart (Postback 2.0) — ativação/renovação/reembolso de assinaturas.
// Coexiste com o webhook Kiwify (/api/checkout/webhook). Grava nas MESMAS
// colunas (kiwify_order_id ← transaction, kiwify_subscription_id ← subscriber),
// distinguindo a origem por provider='hotmart'. Eventos são normalizados para o
// vocabulário interno para que o admin/stats conte as vendas sem alteração.
// =============================================================================

type HotmartPayload = {
  event?: string;
  data?: {
    product?: { id?: number | string; name?: string };
    buyer?: { email?: string; name?: string; checkout_phone?: string; phone?: string };
    purchase?: {
      transaction?: string;
      status?: string;
      recurrence_number?: number;
      price?: { value?: number };
      full_price?: { value?: number };
      payment?: { type?: string; method?: string };
      offer?: { code?: string };
      /** Epoch ms da próxima tentativa de cobrança (ciclo real do gateway). */
      date_next_charge?: number;
    };
    subscription?: {
      subscriber?: { code?: string };
      plan?: { id?: number | string; name?: string };
    };
    // Estrutura do SUBSCRIPTION_CANCELLATION (difere dos eventos de compra)
    subscriber?: { code?: string; email?: string };
  };
};

type ProfileRow = {
  id: string;
  email: string;
  whatsapp: string | null;
  full_name: string | null;
  meta_fbp: string | null;
  meta_fbc: string | null;
  meta_user_agent: string | null;
  city: string | null;
  state: string | null;
  cep: string | null;
};


/**
 * Vencimento do acesso = a data em que a Hotmart tenta a próxima cobrança.
 *
 * Antes era sempre `now + durationMonths * 30 dias`. Isso desalinha do gateway,
 * que cobra por mês-calendário: num mês de 31 dias o acesso vencia ~1 dia ANTES
 * da renovação e o assinante em dia batia na tela de "assinatura expirada".
 * Aconteceu em 04/09/2026 com dois mensais (cobrança 05/09, acesso morto 04/09).
 * O payload já traz `date_next_charge`; usá-lo mantém acesso e cobrança no mesmo
 * calendário, sem folga — o acesso termina exatamente quando a cobrança ocorre.
 *
 * O valor vem de fora, então passa por sanidade: precisa estar no futuro e caber
 * na duração do plano. Fora disso, cai no cálculo antigo. Isso não é margem de
 * cortesia, é limite do que se aceita de um campo não confiável.
 */
function expiresAt(plan: PlanId, dateNextCharge?: number): string {
  // Vitalício é pagamento único: não há próxima cobrança nem duração.
  if (plan === 'lifetime') return LIFETIME_EXPIRES_AT;
  const months   = PLANS[plan].durationMonths;
  const fallback = new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000).toISOString();

  if (typeof dateNextCharge !== 'number' || !Number.isFinite(dateNextCharge)) return fallback;
  const next  = dateNextCharge;
  const teto  = Date.now() + (months * 31 + 2) * 24 * 60 * 60 * 1000;
  if (next <= Date.now() || next > teto) return fallback;

  return new Date(next).toISOString();
}

function notifyEmail(event: string, data: Record<string, unknown>): void {
  fetch('https://poplinecreators.com.br/api/email/notify', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ event, data }),
  }).catch(() => {});
}

/** E-mail de boas-vindas do Membro Fundador (benefícios + consultoria). */
function notifyFounder(userId: string, oldSubscription: FounderOldSubscription): void {
  notifyEmail('founder-welcome', { userId, oldSubscription });
}

export async function POST(req: NextRequest) {
  // 1. Autenticação via hottok (header, no Next.js chega lowercased)
  const hottok = req.headers.get('x-hotmart-hottok');
  if (!process.env.HOTMART_HOTTOK || hottok !== process.env.HOTMART_HOTTOK) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let payload: HotmartPayload;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const supabase = createAdminClient();

  const event          = payload.event ?? '';
  const purchase       = payload.data?.purchase;
  const transaction    = purchase?.transaction ?? null;
  // Compra: data.subscription.subscriber.code + data.buyer.email
  // Cancelamento: data.subscriber.code + data.subscriber.email
  const subscriberCode = payload.data?.subscription?.subscriber?.code ?? payload.data?.subscriber?.code ?? null;
  const email          = (payload.data?.buyer?.email ?? payload.data?.subscriber?.email)?.toLowerCase().trim();
  const rawMethod      = purchase?.payment?.type ?? purchase?.payment?.method ?? null;
  const paymentMethod  = rawMethod ? rawMethod.toLowerCase() : null;
  const isRecAnnual    = isRecAnnualPlan(payload.data?.subscription?.plan);
  const plan           = resolvePlan(payload);

  // Localiza o usuário por email (dados completos para o CAPI)
  const PROFILE_FIELDS = 'id, email, whatsapp, full_name, meta_fbp, meta_fbc, meta_user_agent, city, state, cep';
  let profile: ProfileRow | null = null;
  if (email) {
    const { data } = await supabase
      .from('profiles')
      .select(PROFILE_FIELDS)
      .eq('email', email)
      .single();
    profile = (data as ProfileRow | null) ?? null;
  }
  // `let`: o fluxo alternativo da compra pode criar a conta durante o PURCHASE_APPROVED.
  let userId = profile?.id ?? null;

  // Loga o evento normalizado (nome cru preservado em raw_payload)
  async function logEvent(eventType: string) {
    await supabase.from('subscription_events').insert({
      event_type:             eventType,
      provider:               'hotmart',
      kiwify_order_id:        transaction,
      kiwify_subscription_id: subscriberCode,
      user_id:                userId,
      plan,
      amount:                 purchase?.price?.value ?? null,
      payment_method:         paymentMethod,
      raw_payload:            payload as unknown as Record<string, unknown>,
    });
  }

  /**
   * Assinatura vigente do usuário, para decidir se o evento pode mexer no acesso.
   *
   * Contexto: `subscriptions` tem UMA linha por usuário, mas um assinante pode ter
   * VÁRIAS assinaturas na Hotmart — quem compra um plano novo sem cancelar o antigo
   * fica com duas. Sem comparar o subscriber code, um evento da assinatura antiga
   * (renovação, cancelamento, estorno) atropela o plano que está valendo.
   */
  async function loadCurrentSubscription() {
    if (!userId) return null;
    const { data } = await supabase
      .from('subscriptions')
      .select('plan, expires_at, kiwify_subscription_id, provider')
      .eq('user_id', userId)
      .maybeSingle();
    return (data as {
      plan: PlanId;
      expires_at: string | null;
      kiwify_subscription_id: string | null;
      provider: string | null;
    } | null) ?? null;
  }

  /** Há direito de acesso vigente? null ou data no passado = não. */
  function coversNow(expiresAt: string | null | undefined): boolean {
    if (!expiresAt) return false;
    return new Date(expiresAt).getTime() > Date.now();
  }

  // ------------------------------------------------------------------ APPROVED
  if (event === 'PURCHASE_APPROVED') {
    if (!plan) {
      await logEvent('order_approved');
      console.error('[webhook/hotmart] unresolved plan for offer', purchase?.offer?.code);
      // Venda paga sem plano reconhecido = comprador sem acesso. Não pode ficar
      // só no log: avisa a equipe para ativar à mão e cadastrar o código.
      alertStuckSale({
        motivo:        'Venda aprovada com plano não reconhecido: assinatura NÃO ativada',
        email,
        transacao:     transaction,
        oferta:        purchase?.offer?.code ?? null,
        plano_hotmart: [payload.data?.subscription?.plan?.id, payload.data?.subscription?.plan?.name].filter(Boolean).join(' · ') || null,
        valor:         purchase?.price?.value != null ? String(purchase.price.value) : null,
      });
      return NextResponse.json({ ok: true, skipped: 'unresolved_plan' });
    }

    // Idempotência por transaction (evita dupla ativação e dupla contagem)
    if (transaction) {
      const { data: existing } = await supabase
        .from('payments')
        .select('id')
        .eq('kiwify_order_id', transaction)
        .single();
      if (existing) return NextResponse.json({ ok: true, skipped: 'duplicate' });
    }

    const buyer: Buyer | null = email
      ? {
          email,
          name:        payload.data?.buyer?.name ?? null,
          phone:       payload.data?.buyer?.checkout_phone ?? payload.data?.buyer?.phone ?? null,
          transaction,
        }
      : null;

    // Fluxo alternativo: comprou sem conta (afiliado, ou trocou o e-mail no
    // checkout). Cria a conta e segue o fluxo normal com ela. Erro permanente
    // cai no comportamento antigo; só erro temporário pede reenvio à Hotmart.
    let authUser: User | null = null;
    let accountCreated = false;
    if ((!userId || !profile) && buyer) {
      const ensured = await ensurePurchaseAccount(supabase, buyer);
      if (ensured.kind === 'transient') {
        alertStuckSale({ motivo: `Conta não criada (vai tentar de novo): ${ensured.reason}`, email, transacao: transaction });
        return NextResponse.json({ error: 'account_creation_failed' }, { status: 500 });
      }
      if (ensured.kind === 'permanent') {
        alertStuckSale({ motivo: `Conta não criada: ${ensured.reason}`, email, transacao: transaction });
      } else {
        const { data } = await supabase.from('profiles').select(PROFILE_FIELDS).eq('id', ensured.profileId).single();
        if (data) {
          profile        = data as ProfileRow;
          userId         = profile.id;
          authUser       = ensured.user;
          accountCreated = ensured.created;
        } else {
          alertStuckSale({ motivo: 'Conta criada, mas o perfil não apareceu (vai tentar de novo)', email, transacao: transaction });
          return NextResponse.json({ error: 'profile_missing' }, { status: 500 });
        }
      }
    }

    if (!userId || !profile) {
      await logEvent('order_approved');
      console.warn('[webhook/hotmart] user not found for email', email);
      return NextResponse.json({ ok: true, skipped: 'user_not_found' });
    }

    // Quem ainda não consegue entrar recebe o e-mail de acesso em vez do
    // "plano ativado": conta criada pela compra que nunca entrou, ou cadastro
    // feito pelo site que nunca confirmou o e-mail. Para as demais contas
    // `firstAccess` é falso e nada muda. Falha ao consultar o Auth também.
    if (!authUser) {
      const { data } = await supabase.auth.admin.getUserById(userId);
      authUser = data.user ?? null;
    }
    if (authUser && isUnconfirmedSignup(authUser) && authUser.app_metadata?.first_access_pending !== true) {
      authUser = (await markUnconfirmedForAccess(supabase, authUser)) ?? authUser;
    }
    const firstAccess = !!authUser && needsFirstAccess(authUser);
    if (firstAccess && buyer) {
      await syncPurchaseRecord(supabase, profile, authUser!, buyer);
      if (accountCreated) sendLeadToMktarmy(buyer);
    }

    // Novo vs renovação: recorrência Hotmart > 1 OU já tem histórico de pagamento
    const recurrence = purchase?.recurrence_number ?? 1;
    let isRenewal = recurrence > 1;
    if (!isRenewal) {
      const { count } = await supabase
        .from('payments')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);
      isRenewal = (count ?? 0) > 0;
    }
    await logEvent(isRenewal ? 'subscription_renewed' : 'order_approved');

    // REC_Plano Anual é cobrado mês a mês: o acesso vai até a próxima parcela
    // (+3 dias de folga), e não um ano por parcela. Demais planos: sem mudança.
    const recCharge = isRecAnnual ? recNextCharge(purchase?.date_next_charge) : null;
    const exp    = recCharge ? recExpiresAt(recCharge) : expiresAt(plan, purchase?.date_next_charge);
    const amount = purchase?.price?.value ?? PLANS[plan].priceTotal;

    // Guarda contra rebaixamento: a cobrança de uma assinatura ANTIGA não pode
    // sobrescrever um plano vigente melhor. Aplica quando (a) é a própria
    // assinatura registrada renovando, ou (b) o novo vencimento realmente estende
    // a cobertura — o que cobre primeira compra, renovação e upgrade de verdade.
    const current         = await loadCurrentSubscription();
    const sameSubscription = !!subscriberCode
      && current?.kiwify_subscription_id === subscriberCode;
    // `plan === 'free'` conta como sem cobertura mesmo que expires_at esteja no futuro.
    const hasCoverage      = current?.plan !== 'free' && coversNow(current?.expires_at);
    const extendsCoverage  = !hasCoverage
      || new Date(exp).getTime() > new Date(current!.expires_at!).getTime();
    const applyToSubscription = sameSubscription || extendsCoverage;

    if (applyToSubscription) {
      await supabase.from('subscriptions').upsert({
        user_id:                userId,
        plan,
        started_at:             new Date().toISOString(),
        expires_at:             exp,
        assigned_by:            'payment',
        subscription_status:    'active',
        provider:               'hotmart',
        kiwify_subscription_id: subscriberCode,
        payment_method:         paymentMethod,
      });
      if (recCharge) await recordRecPayment(supabase, userId, subscriberCode, recCharge);
    } else {
      // O pagamento abaixo é registrado de qualquer forma: o dinheiro foi cobrado.
      console.warn('[webhook/hotmart] compra nao aplicada ao acesso (nao estende a cobertura vigente)', {
        userId,
        eventSubscription:  subscriberCode,
        storedSubscription: current?.kiwify_subscription_id,
        incomingPlan:       plan,
        incomingExpires:    exp,
        currentPlan:        current?.plan,
        currentExpires:     current?.expires_at,
      });
    }

    // O erro só é lido para o fluxo alternativo: 23505 = outro request da mesma
    // venda gravou o pagamento antes (reenvio concorrente), e é ele quem manda o
    // e-mail de acesso. Para o resto do fluxo, nada muda.
    const { error: paymentError } = await supabase.from('payments').insert({
      user_id:         userId,
      kiwify_order_id: transaction,
      plan,
      amount,
      status:          'CONFIRMED',
      provider:        'hotmart',
      payment_method:  paymentMethod,
      capi_event_id:   transaction,
    });

    // Acesso Vitalício → Membro Fundador (tag + 500 pontos, idempotente). Se a
    // pessoa tinha assinatura recorrente, a renovação dela seguiria cobrando:
    // cancela pela API da Hotmart; sem credenciais ou com falha, o e-mail de
    // fundador pede que ela cancele e a equipe recebe o alerta.
    let oldSubscription: FounderOldSubscription = null;
    if (plan === 'lifetime') {
      const { error: founderError } = await supabase.rpc('grant_founder', {
        p_user_id: userId, p_transaction: transaction,
      });
      if (founderError) {
        console.error('[webhook/hotmart] grant_founder falhou', userId, founderError);
        alertStuckSale({
          motivo:    `Vitalício ativado, mas o fundador não foi registrado (tag/pontos): ${founderError.message}`,
          email,
          transacao: transaction,
          usuario:   userId,
        });
      }

      const oldCode = current?.plan !== 'lifetime' && current?.kiwify_subscription_id !== subscriberCode
        ? current?.kiwify_subscription_id ?? null
        : null;
      if (oldCode) {
        // Sem credenciais da API (decisão de 27/11/2026), cancelHotmartSubscription
        // devolve 'not_configured' e o próprio comprador cancela: recebe um e-mail
        // só com o passo a passo. Não é venda travada, então a equipe não é alertada.
        const result = current?.provider === 'hotmart' ? await cancelHotmartSubscription(oldCode) : 'not_configured';
        oldSubscription = result === 'cancelled' ? 'cancelled' : 'manual';
        if (oldSubscription === 'manual' && paymentError?.code !== '23505') {
          notifyEmail('founder-cancel-old', { userId });
        }
      }
    }

    // CAPI — Purchase + Subscribe (event_id = transaction ⇒ dedup com o Pixel)
    if (transaction) {
      const names     = (profile.full_name ?? '').trim().split(' ').filter(Boolean);
      const cepDigits = profile.cep ? digitsOnly(profile.cep) : '';
      const userData = {
        em:                sha256(profile.email),
        ph:                profile.whatsapp ? sha256(digitsOnly(profile.whatsapp)) : undefined,
        fn:                names[0]         ? sha256(names[0].toLowerCase())                : undefined,
        ln:                names.length > 1 ? sha256(names[names.length - 1].toLowerCase()) : undefined,
        ct:                profile.city  ? sha256(profile.city)  : undefined,
        st:                profile.state ? sha256(profile.state) : undefined,
        zp:                cepDigits     ? sha256(cepDigits)     : undefined,
        country:           sha256('br'),
        external_id:       sha256(userId),
        fbp:               profile.meta_fbp ?? undefined,
        fbc:               profile.meta_fbc ?? undefined,
        client_user_agent: profile.meta_user_agent ?? undefined,
      };

      const eventTime = Math.floor(Date.now() / 1000);
      sendCAPIEvents([
        {
          event_name:       'Purchase',
          event_time:       eventTime,
          event_id:         transaction,
          event_source_url: 'https://poplinecreators.com.br/obrigado',
          action_source:    'website',
          user_data:        userData,
          custom_data: {
            currency:     'BRL',
            value:        amount,
            content_name: PLANS[plan].name,
            content_ids:  [plan],
            content_type: 'product',
            order_id:     transaction,
          },
        },
        {
          event_name:       'Subscribe',
          event_time:       eventTime,
          event_id:         `${transaction}_sub`,
          event_source_url: 'https://poplinecreators.com.br/obrigado',
          action_source:    'website',
          user_data:        userData,
          custom_data: {
            currency:      'BRL',
            value:         amount,
            content_name:  PLANS[plan].name,
            content_ids:   [plan],
            content_type:  'product',
            order_id:      transaction,
            predicted_ltv: plan === 'lifetime' || PLANS[plan].durationMonths >= 12
              ? amount
              : amount * (12 / PLANS[plan].durationMonths),
          },
        },
      ]).catch(err => console.error('[capi] Purchase/Subscribe error:', err));
    }

    // Marca a primeira assinatura (preserva a data original em quem já assinou)
    await supabase
      .from('profiles')
      .update({
        kiwify_subscription_id: subscriberCode,
        first_subscribed_at:    new Date().toISOString(),
      })
      .eq('id', userId)
      .is('first_subscribed_at', null);

    // Fluxo alternativo: quem ainda não consegue entrar recebe o link de acesso
    // (com o plano vigente) no lugar do "plano ativado".
    if (firstAccess) {
      if (paymentError?.code !== '23505') {
        const accessPlan    = applyToSubscription ? plan : (current?.plan ?? plan);
        const accessExpires = applyToSubscription ? exp : (current?.expires_at ?? exp);
        await sendAccessEmail(supabase, {
          userId,
          email:       authUser!.email ?? profile.email,
          fullName:    profile.full_name || buyer?.name || '',
          planName:    PLANS[accessPlan].name,
          expiresAt:   accessPlan === 'lifetime'
            ? null
            : new Date(accessExpires).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
          variant:     accessVariant(authUser!, isRenewal),
          transaction,
        });
      }
      // O e-mail de acesso cobre a entrada; o de fundador explica os benefícios.
      if (plan === 'lifetime' && paymentError?.code !== '23505') notifyFounder(userId, oldSubscription);
      return NextResponse.json({ ok: true, applied: applyToSubscription, firstAccess: true });
    }

    // Fundador recebe o e-mail próprio no lugar do "plano ativado".
    if (plan === 'lifetime') {
      if (paymentError?.code !== '23505') notifyFounder(userId, oldSubscription);
    } else if (applyToSubscription) {
      // Só avisa quando o plano realmente mudou. Mandar "seu plano mensal foi
      // ativado" para quem segue no anual seria pior que não mandar nada.
      fetch('https://poplinecreators.com.br/api/email/notify', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ event: 'plan-subscribed', data: { userId, planName: PLANS[plan].name, expiresAt: exp } }),
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, applied: applyToSubscription });
  }

  // ------------------------------------------------- REFUND / CHARGEBACK
  if (event === 'PURCHASE_REFUNDED' || event === 'PURCHASE_CHARGEBACK') {
    const isChargeback = event === 'PURCHASE_CHARGEBACK';
    await logEvent(isChargeback ? 'chargeback' : 'order_refunded');

    if (!userId) return NextResponse.json({ ok: true, skipped: 'user_not_found' });

    // Guarda: só revoga o acesso se o estorno for da assinatura que o concede.
    // Quem tem duas assinaturas na Hotmart (comprou plano novo sem cancelar o
    // antigo) teria o plano vigente derrubado pelo estorno da assinatura antiga.
    const current = await loadCurrentSubscription();
    let revoke: boolean;

    if (current?.plan === 'lifetime') {
      // Vitalício só cai com o estorno do próprio vitalício (plano resolvido pelo
      // produto). Estorno de assinatura antiga não pode derrubá-lo — nem quando o
      // pagamento antigo não está em payments, caso em que a regra abaixo revogaria.
      revoke = plan === 'lifetime';
    } else if (current?.kiwify_subscription_id && subscriberCode) {
      revoke = current.kiwify_subscription_id === subscriberCode;
    } else if (!current?.kiwify_subscription_id) {
      // Sem código armazenado não há o que comparar (acontece depois de um
      // cancelamento). Cai para o plano do pagamento estornado: se ele não é o
      // plano vigente, o estorno é de outra assinatura e não deve revogar.
      const { data: refunded } = transaction
        ? await supabase.from('payments').select('plan').eq('kiwify_order_id', transaction).maybeSingle()
        : { data: null };
      revoke = !refunded || (refunded as { plan: PlanId }).plan === current?.plan;
    } else {
      // Há código armazenado, mas o evento veio sem código: não dá para atribuir.
      // Mantém o comportamento anterior para não deixar estorno sem efeito.
      revoke = true;
    }

    if (revoke) {
      await supabase.from('subscriptions').update({
        plan:                   'free',
        expires_at:             null,
        subscription_status:    isChargeback ? 'chargeback' : 'refunded',
        kiwify_subscription_id: null,
      }).eq('user_id', userId);
    } else {
      console.warn('[webhook/hotmart] estorno de outra assinatura: acesso preservado', {
        userId,
        eventSubscription:  subscriberCode,
        storedSubscription: current?.kiwify_subscription_id,
        currentPlan:        current?.plan,
        transaction,
      });
    }

    // Estorno do vitalício tira a tag e os 500 pontos. revoke_founder só age se
    // esta for a transação que concedeu, então estorno de outra compra não mexe.
    if (plan === 'lifetime') {
      const { error: founderError } = await supabase.rpc('revoke_founder', {
        p_user_id: userId, p_transaction: transaction,
      });
      if (founderError) console.error('[webhook/hotmart] revoke_founder falhou', userId, founderError);
    }

    // Independente da decisão acima: o pagamento estornado é marcado como tal.
    // Filtro por transação, então nunca atinge outro pagamento do mesmo usuário.
    if (transaction) {
      await supabase.from('payments')
        .update({ status: isChargeback ? 'CHARGEBACK' : 'REFUNDED' })
        .eq('kiwify_order_id', transaction);
    }

    return NextResponse.json({ ok: true, revoked: revoke });
  }

  // ------------------------------------------------- CANCELAMENTO DE RENOVAÇÃO
  if (event === 'SUBSCRIPTION_CANCELLATION') {
    await logEvent('subscription_cancelled');
    // Prioriza o usuário (PK, via email da conta em data.subscriber.email);
    // fallback pelo código da assinatura se o email não casar com um perfil.
    if (userId) {
      // Guarda: só limpa se a assinatura cancelada for a registrada. Cancelar a
      // assinatura ANTIGA de quem tem duas marcava o usuário como "Cancelando" no
      // admin, mesmo com a renovação automática da vigente intacta.
      const current = await loadCurrentSubscription();
      if (!subscriberCode || current?.kiwify_subscription_id === subscriberCode) {
        await supabase.from('subscriptions')
          .update({ kiwify_subscription_id: null })
          .eq('user_id', userId);
      } else {
        console.warn('[webhook/hotmart] cancelamento de outra assinatura: renovacao preservada', {
          userId,
          eventSubscription:  subscriberCode,
          storedSubscription: current?.kiwify_subscription_id,
        });
      }
    } else if (subscriberCode) {
      await supabase.from('subscriptions')
        .update({ kiwify_subscription_id: null })
        .eq('kiwify_subscription_id', subscriberCode);
    }
    return NextResponse.json({ ok: true });
  }

  // ------------------------------------------------- OUTROS EVENTOS (só log)
  await logEvent(event || 'unknown');
  return NextResponse.json({ ok: true });
}
