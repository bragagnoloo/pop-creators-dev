-- =============================================================================
-- 0056 — Acesso Vitalício (Black Friday 2026): valores novos dos enums
-- =============================================================================
--
-- Separado da 0057 de propósito: o Postgres não deixa usar um valor de enum na
-- mesma transação em que ele foi criado ("unsafe use of new value"). A 0057
-- usa 'lifetime' e 'founder_bonus' em índice e em função SQL, então esta
-- precisa ser aplicada (e commitada) antes.
-- =============================================================================

alter type plan_id          add value if not exists 'lifetime';
alter type point_event_type add value if not exists 'founder_bonus';
