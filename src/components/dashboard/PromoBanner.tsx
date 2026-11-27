'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ROUTES } from '@/lib/constants';
import { isPromoActive, isLifetimeOfferActive } from '@/services/subscriptions';
import { useAuth } from '@/providers/AuthProvider';
import { useFounderIds } from '@/hooks/useFounderIds';

type Slide = { src: string; alt: string; label: string };

const BLACK_FRIDAY: Slide = {
  src: '/banner-black-friday.png',
  alt: 'POPline Creators Black Friday: 30% OFF no plano anual.',
  label: 'Black Friday: 30% OFF no Plano Anual',
};

const LIFETIME: Slide = {
  src: '/banner-vitalicio-fundador.png',
  alt: 'POPline Creators: Acesso Vitalício de Fundador, por tempo limitado.',
  label: 'Acesso Vitalício de Fundador, por tempo limitado',
};

const ROTATE_MS = 6000;

/**
 * Banners promocionais no topo do dashboard. Alterna entre a Black Friday do
 * Anual e o Acesso Vitalício enquanto cada um estiver no ar; com um só, fica
 * fixo; sem nenhum, não renderiza. Quem já é fundador não vê o do Vitalício.
 * As duas artes têm a mesma proporção (~3:1), então trocar não pula a página.
 */
export default function PromoBanner() {
  const { user } = useAuth();
  const { founderIds, isLoading } = useFounderIds();
  const [index, setIndex] = useState(0);

  const isFounder = !!user && founderIds.has(user.id);
  const slides: Slide[] = [
    ...(isPromoActive() ? [BLACK_FRIDAY] : []),
    ...(!isLoading && !isFounder && isLifetimeOfferActive(founderIds.size) ? [LIFETIME] : []),
  ];
  const count = slides.length;

  useEffect(() => {
    if (count < 2) return;
    const id = setInterval(() => setIndex(i => (i + 1) % count), ROTATE_MS);
    return () => clearInterval(id);
  }, [count]);

  if (count === 0) return null;
  const active = index % count;

  return (
    <div className="mb-6">
      <Link
        href={ROUTES.PLANOS}
        aria-label={slides[active].label}
        className="group grid overflow-hidden rounded-2xl ring-1 ring-white/5 transition-transform duration-200 hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-popline-pink"
      >
        {slides.map((s, i) => (
          <Image
            key={s.src}
            src={s.src}
            alt={s.alt}
            width={2167}
            height={726}
            sizes="(min-width: 1024px) 1024px, 100vw"
            priority={i === 0}
            aria-hidden={i !== active}
            className={`col-start-1 row-start-1 block h-auto w-full transition-opacity duration-700 ${
              i === active ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ))}
      </Link>

      {count > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {slides.map((s, i) => (
            <button
              key={s.src}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Ver banner: ${s.label}`}
              aria-current={i === active}
              className="flex min-h-6 min-w-6 items-center justify-center"
            >
              <span className={`block h-1.5 rounded-full transition-all ${
                i === active ? 'w-5 bg-text-primary' : 'w-1.5 bg-text-secondary/40'
              }`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
