-- =============================================================================
-- 0057 — Membros Fundadores (Acesso Vitalício, Black Friday 2026)
-- =============================================================================
--
-- Quem compra o Acesso Vitalício (oferta Hotmart 8vjtk35y / uzkzp51i) vira
-- Membro Fundador:
--   - plano 'lifetime' em subscriptions, com expires_at fixo em 2100 (não null:
--     o webhook trata expires_at null como "sem cobertura", e uma compra
--     qualquer depois rebaixaria o vitalício)
--   - linha em founders → tag dourada no dashboard, no ranking e no admin
--   - +500 pontos (event_type 'founder_bonus'), uma vez por usuário, valendo
--     nos rankings mensal e geral
--
-- Segurança (incidente de out/2026, migration 0045): a condição de fundador
-- NÃO é coluna de profiles. Fica numa tabela sem nenhuma policy (RLS ligado),
-- escrita só pelo webhook (service_role) via grant_founder/revoke_founder. A
-- leitura pública é só a lista de ids ativos, por get_founder_ids().
--
-- Estorno/chargeback: revoke_founder só revoga se a transação estornada for a
-- que concedeu, e apaga os 500 pontos.
-- =============================================================================

create table if not exists founders (
  user_id     uuid primary key references profiles(id) on delete cascade,
  transaction text,
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz
);

alter table founders enable row level security;
-- Sem policies: anon/authenticated não leem nem escrevem. service_role ignora RLS.

-- Os 500 pontos de fundador entram uma vez por usuário.
create unique index if not exists user_points_founder_unique
  on user_points (user_id)
  where event_type = 'founder_bonus';

-- -----------------------------------------------------------------------------
-- Vitalício pontua no ranking (aulas, login diário, campanhas), como o Anual.
-- -----------------------------------------------------------------------------
create or replace function is_ranking_eligible(p_user_id uuid)
returns boolean language sql security definer stable
set search_path = public, pg_temp as $$
  select exists (
    select 1 from subscriptions
    where user_id = p_user_id
      and plan in ('semester', 'yearly', 'lifetime')
      and (expires_at is null or expires_at > now())
  );
$$;

-- -----------------------------------------------------------------------------
-- grant_founder — marca o fundador e dá os 500 pontos (idempotente).
-- Reativa quem tinha sido revogado (comprou de novo depois de um estorno).
-- -----------------------------------------------------------------------------
create or replace function grant_founder(p_user_id uuid, p_transaction text)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  insert into founders (user_id, transaction)
  values (p_user_id, p_transaction)
  on conflict (user_id) do update
    set transaction = excluded.transaction,
        granted_at  = now(),
        revoked_at  = null
    where founders.revoked_at is not null;

  insert into user_points (user_id, points, event_type, reference_id, event_date)
  values (p_user_id, 500, 'founder_bonus', null, current_date)
  on conflict do nothing;
end;
$$;

-- -----------------------------------------------------------------------------
-- revoke_founder — estorno/chargeback da compra que concedeu. Devolve true se
-- revogou. Estorno de outra transação (ex.: assinatura antiga) não mexe.
-- -----------------------------------------------------------------------------
create or replace function revoke_founder(p_user_id uuid, p_transaction text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  update founders
     set revoked_at = now()
   where user_id = p_user_id
     and revoked_at is null
     and transaction is not distinct from p_transaction;

  if not found then
    return false;
  end if;

  delete from user_points
   where user_id = p_user_id
     and event_type = 'founder_bonus';

  return true;
end;
$$;

-- -----------------------------------------------------------------------------
-- get_founder_ids — ids dos fundadores ativos, para a tag (ranking, dashboard,
-- admin). Só ids: nada de transação ou data sai daqui.
-- -----------------------------------------------------------------------------
create or replace function get_founder_ids()
returns setof uuid language sql security definer stable
set search_path = public, pg_temp as $$
  select user_id from founders where revoked_at is null;
$$;

-- Permissões no padrão da 0049: ninguém executa por padrão.
revoke execute on function grant_founder(uuid, text)  from public, anon, authenticated;
revoke execute on function revoke_founder(uuid, text) from public, anon, authenticated;
revoke execute on function get_founder_ids()          from public, anon, authenticated;
grant  execute on function grant_founder(uuid, text)  to service_role;
grant  execute on function revoke_founder(uuid, text) to service_role;
grant  execute on function get_founder_ids()          to service_role, authenticated;
