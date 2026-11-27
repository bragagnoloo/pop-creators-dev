import { createClient } from '@/lib/supabase/client';

/**
 * Membros Fundadores ativos (Acesso Vitalício, migration 0057). A RPC devolve
 * só os ids; o tamanho da lista também decide se a oferta esgotou.
 */
export async function getFounderIds(): Promise<Set<string>> {
  const supabase = createClient();
  const { data } = await supabase.rpc('get_founder_ids');
  return new Set(((data ?? []) as string[]).map(String));
}
