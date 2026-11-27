import Link from 'next/link';
import PromoCountdown from '@/components/ui/PromoCountdown';
import { LIFETIME_DEADLINE_MS, LIFETIME_PRICE } from '@/services/subscriptions';

const BENEFITS = [
  'Acesso vitalício à plataforma, sem mensalidade',
  'Tag dourada de Fundador no seu perfil e no ranking',
  '+500 pontos no ranking',
  'Consultoria de 30 min com o time POPline',
  '5x mais prioridade na seleção + oportunidades exclusivas',
];

const brl = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

/**
 * Oferta do Acesso Vitalício (Black Friday 2026). Quem decide exibir é a tela,
 * com isLifetimeOfferActive(): some no prazo ou ao esgotar e não volta.
 * Vagas limitadas, mas sem número na tela (decisão comercial).
 * `compact` é a versão do Paywall.
 */
export default function LifetimeOfferCard({
  href, onClick, disabled = false, compact = false,
}: {
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  // Botão próprio: o `gradient-bg` do Button (CSS fora de layer) venceria o dourado.
  const button = (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`gold-bg inline-flex w-full items-center justify-center rounded-xl font-black text-black shadow-lg shadow-gold/30 transition-all duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-light/60 cursor-pointer ${
        compact ? 'min-h-11 px-5 py-2.5 text-sm' : 'min-h-12 px-8 py-3.5 text-base'
      }`}
    >
      Quero ser Fundador
    </button>
  );

  return (
    <div className="gold-bg relative rounded-3xl p-[1.5px] shadow-[0_0_80px_-16px] shadow-gold/50">
      <div className={`relative h-full rounded-[calc(1.5rem-1.5px)] bg-surface ${compact ? 'p-5' : 'p-7 md:p-9'}`}>
        <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black px-4 py-1 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-gold-light ring-1 ring-gold">
          Black Friday · Vagas limitadas
        </span>

        <div className={compact ? 'space-y-4' : 'grid gap-8 md:grid-cols-[1fr_1fr] md:items-center'}>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gold">Membro Fundador</p>
            <h3 className={`mt-1 font-black ${compact ? 'text-xl' : 'text-3xl'}`}>
              Acesso <span className="gold-text">Vitalício</span>
            </h3>
            <p className="mt-2 text-sm text-text-secondary leading-relaxed">
              Compra única, sem assinatura: você nunca mais paga mensalidade. Oferta por tempo limitado, só para as
              primeiras vagas: encerra em <strong className="text-text-primary">30/11 às 23:59</strong> e não volta.
            </p>

            <div className="mt-5">
              <div className="flex items-center gap-2">
                <span className="text-sm text-text-secondary line-through">{brl(LIFETIME_PRICE.from)}</span>
                <span className="gold-bg rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-black">
                  Black Friday
                </span>
              </div>
              <div className="flex items-end gap-1.5">
                <span className={`font-bold text-text-secondary ${compact ? 'mb-1 text-lg' : 'mb-1.5 text-xl'}`}>
                  {LIFETIME_PRICE.installments}x
                </span>
                <span className={`font-black ${compact ? 'text-4xl' : 'text-5xl'}`}>{brl(LIFETIME_PRICE.installment)}</span>
              </div>
              <p className="mt-1 text-xs text-text-secondary">ou {brl(LIFETIME_PRICE.to)} à vista</p>
            </div>
          </div>

          <div className="space-y-4">
            <ul className="space-y-2.5">
              {BENEFITS.map(b => (
                <li key={b} className="flex items-start gap-2.5 text-sm">
                  <svg className="mt-0.5 h-4 w-4 shrink-0 text-gold" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span className="text-text-primary">{b}</span>
                </li>
              ))}
            </ul>

            <PromoCountdown deadline={LIFETIME_DEADLINE_MS} tone="gold" />

            {href ? <Link href={href} className="block">{button}</Link> : button}
          </div>
        </div>
      </div>
    </div>
  );
}
