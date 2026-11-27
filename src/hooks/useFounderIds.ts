'use client';

import useSWR from 'swr';
import { getFounderIds } from '@/services/founders';

/** Fundadores ativos, uma busca compartilhada por todos os componentes da tela. */
export function useFounderIds() {
  const { data, isLoading } = useSWR('founder-ids', getFounderIds, { revalidateOnFocus: false });
  return { founderIds: data ?? new Set<string>(), isLoading };
}
