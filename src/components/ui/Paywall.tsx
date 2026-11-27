'use client';

import { useEffect } from 'react';
import Button from './Button';
import PromoCountdown from './PromoCountdown';
import { useAuth } from '@/providers/AuthProvider';
import { useCheckout } from '@/hooks/useCheckout';
import { PLANS, PLAN_ORDER, isPromoActive, isLifetimeOfferActive, PROMO_PRICES, PROMO_LABEL } from '@/services/subscriptions';
import { useFounderIds } from '@/hooks/useFounderIds';
import LifetimeOfferCard from '@/components/plans/LifetimeOfferCard';
import { PAYWALL_TITLE, PAYWALL_PRESETS, type PaywallContext } from '@/lib/paywall-presets';
import type { PlanId } from '@/types';

interface PaywallProps {
  isOpen: boolean;
  onClose: () => void;
  feature?: string;
  description?: string;
  context?: PaywallContext;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });
}

export default function Paywall({ isOpen, onClose, feature, description, context = 'default' }: PaywallProps) {
  const { user } = useAuth();
  const { subscribeTo, busy } = useCheckout(user);
  const preset = PAYWALL_PRESETS[context];
  const promo = isPromoActive();
  const { founderIds, isLoading: loadingFounders } = useFounderIds();
  const showLifetime = !loadingFounders && isLifetimeOfferActive(founderIds.size);

  useEffect(() => {
    if (isOpen) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Compat com a prop legada `feature`/`description`: se passar `description`
  // explícita, usa ela. Senão, usa o preset.
  const subtitle =
    description ?? (feature && context === 'default' ? `${feature} faz parte dos planos pagos.` : preset.description);

  // Planos pagos só (free é o status atual de quem viu o paywall). O vitalício
  // tem card próprio, só enquanto a oferta estiver no ar.
  const paidPlans = PLAN_ORDER.filter(id => id !== 'free' && id !== 'lifetime') as Exclude<PlanId, 'free' | 'lifetime'>[];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface border border-popline-pink/30 rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl shadow-popline-pink/10">
        {/* Header com gradient */}
        <div className="relative gradient-bg p-6 text-center">
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="absolute top-3 right-3 min-h-11 min-w-11 rounded-full bg-black/30 hover:bg-black/50 text-white flex items-center justify-center leading-none text-xl"
          >
            ×
          </button>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center mb-3">
            <svg className="w-7 h-7 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 22l1-7-5-5h7l3-7 3 7h7l-5 5 1 7-6-4z" />
            </svg>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">{PAYWALL_TITLE}</h2>
          <p className="text-sm text-white/90 mt-2 leading-relaxed">{subtitle}</p>
        </div>

        <div className="p-6 space-y-5">
          {/* Benefícios contextuais */}
          <ul className="space-y-2">
            {preset.features.map(f => (
              <li key={f} className="flex items-center gap-2 text-sm">
                <svg className="w-4 h-4 text-green-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                {f}
              </li>
            ))}
          </ul>

          {/* Bloco de planos */}
          <div className="space-y-3">
            <p className="text-sm font-semibold text-center text-popline-light">
              {preset.plansHeading}
            </p>

            {showLifetime && (
              <div className="pt-3">
                <LifetimeOfferCard compact onClick={() => subscribeTo('lifetime')} disabled={busy} />
              </div>
            )}

            {paidPlans.map(planId => {
              const plan = PLANS[planId];
              const pr = promo ? PROMO_PRICES[planId] : undefined;
              const isHighlight = planId === 'yearly';
              return (
                // Anual em destaque: borda em degradê e brilho rosa, como na aba Planos.
                <div
                  key={planId}
                  className={`relative rounded-2xl transition-colors ${
                    isHighlight
                      ? 'p-[1.5px] gradient-bg shadow-[0_0_40px_-10px] shadow-popline-pink/60 mt-2'
                      : 'border border-border'
                  }`}
                >
                <div className={`relative rounded-[calc(1rem-1.5px)] ${isHighlight ? 'bg-surface p-5' : 'bg-background p-4'}`}>
                  {isHighlight && (
                    <span className="absolute -top-3 left-4 text-[10px] font-black uppercase tracking-wider px-3 py-0.5 rounded-full bg-black text-white ring-1 ring-popline-pink whitespace-nowrap">
                      {pr ? <>Black Friday · <span className="text-popline-pink">{PROMO_LABEL}</span></> : 'Mais popular'}
                    </span>
                  )}
                  <div className="flex items-baseline justify-between gap-2 mb-2">
                    <span className={`font-bold ${isHighlight ? 'text-lg' : 'text-base'}`}>{plan.name}</span>
                    {plan.modifier > 0 && (
                      <span className="text-[11px] text-text-secondary">
                        {plan.modifier}x prioridade em campanhas
                      </span>
                    )}
                  </div>
                  <div className="mb-3">
                    {pr && (
                      <span className="mr-2 text-sm text-text-secondary line-through">
                        {formatBRL(plan.monthlyEquivalent)}
                      </span>
                    )}
                    <span className={`font-bold ${isHighlight ? 'text-3xl' : 'text-2xl'}`}>
                      {formatBRL(pr ? pr.monthlyEquivalent : plan.monthlyEquivalent)}
                    </span>
                    <span className="text-sm text-text-secondary">/mês</span>
                    {pr && (
                      <span className="ml-2 align-middle text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-popline-pink text-white">
                        {PROMO_LABEL}
                      </span>
                    )}
                    {plan.durationMonths > 1 && (
                      <p className="text-[11px] text-text-secondary mt-0.5">
                        Pago {formatBRL(pr ? pr.priceTotal : plan.priceTotal)} a cada {plan.durationMonths} meses
                      </p>
                    )}
                  </div>
                  {pr && <PromoCountdown className="mb-2" />}
                  <Button
                    className="w-full min-h-11"
                    variant={isHighlight ? 'primary' : 'secondary'}
                    onClick={() => subscribeTo(planId)}
                    disabled={busy}
                  >
                    {busy ? 'Redirecionando...' : pr ? `Garantir ${PROMO_LABEL}` : 'Assinar'}
                  </Button>
                </div>
                </div>
              );
            })}
          </div>

          {/* Botão discreto de saída */}
          <div className="flex justify-center pt-1">
            <button
              onClick={onClose}
              disabled={busy}
              className="text-sm text-text-secondary hover:text-text-primary transition-colors px-4 py-2 disabled:opacity-50"
            >
              Continuar Explorando
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
