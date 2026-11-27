/**
 * Tag dourada de Membro Fundador (Acesso Vitalício, Black Friday 2026).
 * `size="xs"` cabe ao lado do nome em listas e no admin.
 */
export default function FounderBadge({ size = 'sm' }: { size?: 'xs' | 'sm' }) {
  return (
    <span
      title="Membro Fundador"
      className={`gold-bg inline-flex shrink-0 items-center gap-1 rounded-full font-black uppercase tracking-wide text-black shadow-[0_0_12px_-2px] shadow-gold/60 ${
        size === 'xs' ? 'px-1.5 py-px text-[9px]' : 'px-2 py-0.5 text-[10px]'
      }`}
    >
      <svg className={size === 'xs' ? 'h-2.5 w-2.5' : 'h-3 w-3'} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M5 16 3 5l5.5 5L12 4l3.5 6L21 5l-2 11H5zm0 2h14v2H5v-2z" />
      </svg>
      Fundador
    </span>
  );
}
