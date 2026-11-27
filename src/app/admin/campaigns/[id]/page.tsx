'use client';

import { useState, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/providers/AuthProvider';
import { useLoadOnMount } from '@/hooks/useLoadOnMount';
import { createClient } from '@/lib/supabase/client';
import { Campaign, CampaignApplication, CampaignArchiveImpact, UserProfile, BalanceCredit, CampaignDelivery, StageReadiness, CampaignStage, DeliveryRevision, PublicationRevision } from '@/types';
import * as campaignService from '@/services/campaigns';
import * as userService from '@/services/users';
import * as walletService from '@/services/wallet';
import * as deliveryService from '@/services/deliveries';
import * as analyticsService from '@/services/analytics';
import * as subService from '@/services/subscriptions';
import * as stagesService from '@/services/campaign-stages';
import * as revisionsService from '@/services/delivery-revisions';
import * as pubRevisionsService from '@/services/publication-revisions';
import * as badgesService from '@/services/creator-badges';
import type { PlanId } from '@/types';
import BarChart from '@/components/ui/BarChart';
import PieChart from '@/components/ui/PieChart';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Avatar from '@/components/ui/Avatar';
import FounderBadge from '@/components/ui/FounderBadge';
import { useFounderIds } from '@/hooks/useFounderIds';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import CollapsibleSection from '@/components/ui/CollapsibleSection';
import CampaignNoticesSection from '@/components/admin/CampaignNoticesSection';
import CampaignSchedule from '@/components/admin/campaign-stages/CampaignSchedule';
import CampaignTimeline from '@/components/admin/campaign-stages/CampaignTimeline';
import Stage00Opening from '@/components/admin/campaign-stages/Stage00Opening';
import Stage01Selection from '@/components/admin/campaign-stages/Stage01Selection';
import Stage01Guests from '@/components/admin/campaign-stages/Stage01Guests';
import Stage02Briefing from '@/components/admin/campaign-stages/Stage02Briefing';
import Stage03DeliveryDates from '@/components/admin/campaign-stages/Stage03DeliveryDates';
import Stage04ReviewDeliverables from '@/components/admin/campaign-stages/Stage04ReviewDeliverables';
import Stage05PublicationSchedule from '@/components/admin/campaign-stages/Stage05PublicationSchedule';
import Stage06ReviewPublications from '@/components/admin/campaign-stages/Stage06ReviewPublications';
import Stage07ExportCSV from '@/components/admin/campaign-stages/Stage07ExportCSV';
import Stage08Report from '@/components/admin/campaign-stages/Stage08Report';
import CampaignAuditLog from '@/components/admin/campaign-stages/CampaignAuditLog';
import { ROUTES } from '@/lib/constants';

interface Row {
  application: CampaignApplication;
  profile: UserProfile | null;
  credit: BalanceCredit | null;
  deliveries: CampaignDelivery[];
  plan: PlanId;
  /** Selos internos de seleção. Só painel admin — ver services/creator-badges. */
  badges: badgesService.CreatorBadgeData | null;
}

interface CreditAmount {
  amount: number;
  confirmed: number;
  total: number;
}

// O cachê da campanha é o valor de todas as entregas somadas. Em campanha com
// mais de uma entrega, o criador recebe só pelas entregas com publicação
// confirmada (Etapa 06): quem fez 2 de 3 recebe 2/3 do cachê. Campanha de
// entrega única segue pagando o cachê cheio, como antes.
function computeCreditAmount(row: Row, cache: number, deliveryCount: number): CreditAmount {
  const total = Math.max(deliveryCount, 1);
  if (total === 1) return { amount: cache, confirmed: 1, total };
  const confirmed = Math.min(
    row.deliveries.filter(d => d.publicationStatus === 'confirmed').length,
    total
  );
  // Todas confirmadas → cachê exato, sem resíduo de arredondamento (ex.: 500/3).
  const amount = confirmed === total ? cache : Math.round((cache / total) * confirmed * 100) / 100;
  return { amount, confirmed, total };
}

export default function CampaignControlPanel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const router = useRouter();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [readiness, setReadiness] = useState<StageReadiness | null>(null);
  const [revisionsByDelivery, setRevisionsByDelivery] = useState<Map<string, DeliveryRevision[]>>(new Map());
  const [publicationRevisionsByDelivery, setPublicationRevisionsByDelivery] = useState<Map<string, PublicationRevision[]>>(new Map());
  const [loaded, setLoaded] = useState(false);
  // Zona de perigo: arquivamento da campanha
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveImpact, setArchiveImpact] = useState<CampaignArchiveImpact | null>(null);
  const [archiveText, setArchiveText] = useState('');
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  // Admin designado (etiqueta interna)
  const [editingAssigned, setEditingAssigned] = useState(false);
  const [assignedInput, setAssignedInput] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignedError, setAssignedError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (user?.role === 'campaign_admin') {
      const supabase = createClient();
      const { data } = await supabase
        .from('admin_campaign_assignments')
        .select('campaign_id')
        .eq('admin_id', user.id)
        .eq('campaign_id', id)
        .maybeSingle();
      if (!data) {
        router.replace('/admin/campaigns');
        return;
      }
    }

    const c = await campaignService.getCampaignById(id);
    if (c) {
      c.cache = c.cache ?? 0;
      c.deliveryCount = c.deliveryCount ?? 1;
    }
    setCampaign(c);
    setLoaded(true);
    if (!c) return;
    const apps = await campaignService.getCampaignApplications(id);
    const userIds = apps.map(a => a.userId);

    // Carrega tudo em batch (5 queries em vez de 5 * N)
    const [profilesMap, plansMap, allCredits, allDeliveries, badgesMap] = await Promise.all([
      userService.getProfilesByIds(userIds),
      subService.getPlansForUsers(userIds),
      walletService.getCampaignCredits(id),
      deliveryService.getCampaignDeliveries(id),
      badgesService.getBadgesForUsers(userIds),
    ]);

    // Indexa por userId
    const creditByUser = new Map(allCredits.map(cr => [cr.userId, cr]));
    const deliveriesByUser = new Map<string, CampaignDelivery[]>();
    for (const d of allDeliveries) {
      const list = deliveriesByUser.get(d.userId) ?? [];
      list.push(d);
      deliveriesByUser.set(d.userId, list);
    }

    // Pra approveds sem delivery suficiente, ensureDeliveries cria (raro, só em primeira approve)
    const rows = await Promise.all(
      apps.map(async app => {
        let deliveries = deliveriesByUser.get(app.userId) ?? [];
        if (app.status === 'approved' && deliveries.length < c.deliveryCount) {
          deliveries = await deliveryService.ensureDeliveries(id, app.userId, c.deliveryCount);
        } else {
          deliveries = deliveries.sort((a, b) => a.index - b.index);
        }
        return {
          application: app,
          profile: profilesMap.get(app.userId) ?? null,
          credit: creditByUser.get(app.userId) ?? null,
          deliveries,
          plan: plansMap.get(app.userId) ?? 'free' as PlanId,
          badges: badgesMap.get(app.userId) ?? null,
        };
      })
    );
    setRows(rows);

    const rdy = await stagesService.getStageReadiness(id);
    if (rdy.success) setReadiness(rdy.data);

    // Busca todas as revisões da campanha e agrupa por delivery_id
    const allRevisions = await revisionsService.getRevisionsForCampaign(id);
    const map = new Map<string, DeliveryRevision[]>();
    for (const rev of allRevisions) {
      const list = map.get(rev.deliveryId) ?? [];
      list.push(rev);
      map.set(rev.deliveryId, list);
    }
    setRevisionsByDelivery(map);

    // Revisões de publicação
    const allPubRevisions = await pubRevisionsService.getPublicationRevisionsForCampaign(id);
    const pubMap = new Map<string, PublicationRevision[]>();
    for (const rev of allPubRevisions) {
      const list = pubMap.get(rev.deliveryId) ?? [];
      list.push(rev);
      pubMap.set(rev.deliveryId, list);
    }
    setPublicationRevisionsByDelivery(pubMap);
  }, [id, user, router]);

  useLoadOnMount(() => {
    if (!user) return;
    void load();
  }, [user?.id, load]);

  if (!campaign) {
    return (
      <div>
        <Link href={ROUTES.ADMIN_CAMPAIGNS} className="text-sm text-text-secondary hover:text-white">
          ← Campanhas
        </Link>
        <Card className="mt-4">
          <p className="text-center text-text-secondary">
            {loaded ? 'Campanha não encontrada.' : 'Carregando campanha...'}
          </p>
        </Card>
      </div>
    );
  }

  const handleCreate = async (userId: string) => {
    // Guarda de interface; quem barra de verdade é o trigger
    // a_guard_credit_not_disqualified (migration 0037), porque o insert sai do
    // navegador direto no PostgREST.
    const target = rows.find(r => r.application.userId === userId);
    if (!target || target.application.disqualifiedAt) return;
    const { amount } = computeCreditAmount(target, campaign.cache, campaign.deliveryCount ?? 1);
    if (amount <= 0) return;
    let created: BalanceCredit | null = null;
    try {
      created = await walletService.createCredit(userId, campaign.id, amount);
    } catch (err) {
      alert(`Não foi possível gerar o saldo: ${err instanceof Error ? err.message : 'erro desconhecido'}`);
    }
    if (!created) {
      load();
      return;
    }
    fetch('/api/email/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'credit-processing',
        data: { userId, campaignTitle: campaign.title, amount },
      }),
    }).catch(() => {});
    load();
  };

  const handleRelease = async (creditId: string) => {
    const matchRow = rows.find(r => r.credit?.id === creditId);
    if (matchRow?.application.disqualifiedAt) return;
    await walletService.releaseCredit(creditId);
    if (matchRow) {
      fetch('/api/email/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'credit-released',
          data: {
            userId: matchRow.application.userId,
            campaignTitle: campaign.title,
            amount: matchRow.credit!.amount,
          },
        }),
      }).catch(() => {});
    }
    load();
  };

  const handleDeliveryDate = async (deliveryId: string, date: string) => {
    // date é "YYYY-MM-DD" (local). Parsea como meia-noite local para evitar
    // off-by-one quando a TZ é negativa.
    const localDate = date ? new Date(date + 'T00:00:00') : null;
    await deliveryService.updateDelivery(deliveryId, {
      scheduledDate: localDate ? localDate.toISOString() : null,
    });
    if (localDate) {
      const matchRow = rows.find(r => r.deliveries.some(d => d.id === deliveryId));
      if (matchRow) {
        const delivery = matchRow.deliveries.find(d => d.id === deliveryId);
        fetch('/api/email/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'delivery-scheduled',
            data: {
              userId: matchRow.application.userId,
              campaignTitle: campaign.title,
              deliveryDate: localDate.toLocaleDateString('pt-BR'),
              deliveryIndex: delivery?.index ?? 1,
            },
          }),
        }).catch(() => {});
      }
    }
    load();
  };

  const handleCompleteStage = async (note: string | null) => {
    const stage = (campaign?.currentStage ?? 0) as CampaignStage;
    const result = await stagesService.completeStage(campaign!.id, stage, note ?? undefined);
    if (result.success) await load();
    return result.success
      ? { success: true as const }
      : { success: false as const, error: result.error };
  };

  const handleDecide = async (applicationId: string, status: 'approved' | 'rejected') => {
    const updated = await campaignService.updateApplicationStatus(applicationId, status);
    if (!updated) {
      alert('Não foi possível atualizar a candidatura. Verifique sua permissão e tente novamente.');
      return;
    }
    if (status === 'approved') {
      const matchRow = rows.find(r => r.application.id === applicationId);
      if (matchRow) {
        fetch('/api/email/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'application-approved',
            data: { userId: matchRow.application.userId, campaignTitle: campaign!.title },
          }),
        }).catch(() => {});
      }
    }
    await load();
  };

  const handleSaveDeadline = async (
    stage: CampaignStage,
    newDate: string,
    reason: string | null
  ) => {
    const result = await stagesService.setStageDeadline(
      campaign!.id,
      stage,
      newDate,
      reason ?? undefined
    );
    if (result.success) await load();
    return result.success
      ? { success: true as const }
      : { success: false as const, error: result.error };
  };

  const byPlanDesc = (a: Row, b: Row) => subService.getPlanRank(b.plan) - subService.getPlanRank(a.plan);
  const approved = rows.filter(r => r.application.status === 'approved').sort(byPlanDesc);
  // Pendentes ficam só dentro do Stage01Selection; aqui mostramos apenas rejeitados (histórico).
  const others = rows.filter(r => r.application.status === 'rejected').sort(byPlanDesc);
  const canManage = true; // página já é protegida pelo redirect inicial
  const currentStage = (campaign.currentStage ?? 0) as CampaignStage;
  const isMasterAdmin = user?.role === 'admin';

  const handleAssignAdmin = async () => {
    setAssigning(true);
    setAssignedError(null);
    const result = await campaignService.setCampaignAssignedAdmin(id, assignedInput);
    setAssigning(false);
    if (!result.success) {
      setAssignedError(result.error);
      return;
    }
    setEditingAssigned(false);
    load();
  };

  const openArchive = async () => {
    setArchiveText('');
    setArchiveError(null);
    setArchiveOpen(true);
    setArchiveImpact(await campaignService.getCampaignArchiveImpact(id));
  };

  const handleArchive = async () => {
    setArchiving(true);
    const result = await campaignService.archiveCampaign(id);
    setArchiving(false);
    if (!result.success) {
      setArchiveError(result.error);
      return;
    }
    router.replace(ROUTES.ADMIN_CAMPAIGNS);
  };

  return (
    <div className="space-y-6">
      <div>
        <Link href={ROUTES.ADMIN_CAMPAIGNS} className="text-sm text-text-secondary hover:text-white">
          ← Campanhas
        </Link>
        <h1 className="text-2xl font-bold mt-2">{campaign.title}</h1>
        <div className="flex flex-wrap gap-1.5 mt-1">
          {campaign.hasCache && campaign.cache > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
              Cachê {walletService.formatBRL(campaign.cache)}
            </span>
          )}
          {campaign.hasPermuta && (
            <span className="text-xs px-2 py-0.5 rounded-full border bg-sky-500/15 text-sky-400 border-sky-500/30">
              Permuta
            </span>
          )}
          {campaign.hasCommission && (
            <span className="text-xs px-2 py-0.5 rounded-full border bg-purple-500/15 text-purple-400 border-purple-500/30">
              {campaign.commissionPercentage != null ? `${campaign.commissionPercentage}% comissão` : 'Comissão'}
            </span>
          )}
        </div>
        <p className="text-sm text-text-secondary mt-1">
          {campaign.deliveryCount ?? 1} entrega{(campaign.deliveryCount ?? 1) > 1 ? 's' : ''} por criador
        </p>
      </div>

      {/*
        Admin designado — etiqueta de controle interno da equipe (migration 0041).
        Não concede permissão nenhuma: quem gerencia a campanha de fato continua
        sendo definido na aba Admins. Só o master admin vê e edita este bloco.
      */}
      {isMasterAdmin && (
        <Card>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide">
                Admin designado
              </h2>
              {editingAssigned ? (
                <p className="text-xs text-text-secondary mt-1">
                  Digite o nome e clique em atribuir. Em branco remove a designação.
                </p>
              ) : campaign.assignedAdminName ? (
                <div className="mt-2">
                  <Badge variant="slate">{campaign.assignedAdminName}</Badge>
                </div>
              ) : (
                <p className="text-sm text-text-secondary mt-1">Nenhum admin designado.</p>
              )}
            </div>

            {editingAssigned ? (
              <div className="flex items-end gap-2 flex-wrap">
                <Input
                  value={assignedInput}
                  onChange={e => setAssignedInput(e.target.value)}
                  placeholder="Nome do admin responsavel"
                  maxLength={80}
                  className="w-56"
                />
                <Button size="sm" disabled={assigning} onClick={handleAssignAdmin}>
                  {assigning ? 'Atribuindo...' : 'Atribuir'}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setEditingAssigned(false);
                    setAssignedError(null);
                  }}
                >
                  Cancelar
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setAssignedInput(campaign.assignedAdminName ?? '');
                  setAssignedError(null);
                  setEditingAssigned(true);
                }}
              >
                {campaign.assignedAdminName ? 'Editar' : 'Designar'}
              </Button>
            )}
          </div>

          {assignedError && <p className="text-sm text-red-400 mt-3">{assignedError}</p>}

          <p className="text-xs text-text-secondary mt-3">
            Controle interno. Não altera a campanha, não aparece para creators e não da acesso a nada.
          </p>
        </Card>
      )}

      {/* 1. Métricas no topo */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-4">
            Candidaturas por dia (últimos 14)
          </h2>
          <BarChart
            data={analyticsService
              .bucketizeByDay(rows.map(r => r.application), app => app.appliedAt, 14)
              .map(({ label, value }) => ({ label, value }))}
          />
        </Card>
        <Card>
          <h2 className="text-sm font-semibold text-text-secondary uppercase tracking-wide mb-4">
            Status das candidaturas
          </h2>
          {(() => {
            const counts = analyticsService.applicationStatusCounts(rows.map(r => r.application));
            return (
              <PieChart
                data={[
                  { label: 'Aprovadas', value: counts.approved, color: '#10b981' },
                  { label: 'Aguardando análise', value: counts.pending, color: '#f59e0b' },
                  { label: 'Reprovadas', value: counts.rejected, color: '#6b7280' },
                ]}
              />
            );
          })()}
        </Card>
      </div>

      {/* 2. Cronograma da campanha */}
      <CampaignSchedule
        campaignId={campaign.id}
        schedule={readiness?.schedule ?? []}
        currentStage={currentStage}
        canEdit={canManage}
        onSaveDeadline={handleSaveDeadline}
        onBulkSaved={load}
      />

      {/* 3. Progresso da campanha */}
      <CampaignTimeline
        currentStage={currentStage}
        readiness={readiness}
        canComplete={canManage}
        onComplete={handleCompleteStage}
      />

      {/* 4. Avisos da campanha (colapsável) */}
      <CollapsibleSection
        title="Avisos da campanha"
        description="Mensagens enviadas aos participantes aprovados"
      >
        <CampaignNoticesSection
          campaignId={campaign.id}
          campaignTitle={campaign.title}
          approved={approved
            .filter(r => !r.application.disqualifiedAt)
            .map(r => ({ application: r.application, profile: r.profile }))}
        />
      </CollapsibleSection>

      {/* 5. Etapas (cada uma colapsável, fechadas por padrão) */}
      <CollapsibleSection
        title="Etapa 00 — Abertura"
        description="Dados gerais da campanha (criação)"
      >
        <Stage00Opening campaign={campaign} />
      </CollapsibleSection>

      <CollapsibleSection
        title={campaign.isInvite ? 'Etapa 01 — Adicionar Convidados' : 'Etapa 01 — Seleção'}
        description={
          campaign.isInvite
            ? 'Adicionar participantes diretamente, link do grupo e presença no WhatsApp'
            : 'Aprovar candidatos, link do grupo e presença no WhatsApp'
        }
      >
        {campaign.isInvite ? (
          <Stage01Guests
            campaignId={campaign.id}
            campaignTitle={campaign.title}
            whatsappLink={campaign.whatsappGroupLink ?? null}
            approved={approved.map(r => ({ application: r.application, profile: r.profile }))}
            onChanged={load}
          />
        ) : (
          <Stage01Selection
            campaignId={campaign.id}
            whatsappLink={campaign.whatsappGroupLink ?? null}
            approved={approved.map(r => ({ application: r.application, profile: r.profile, badges: r.badges }))}
            pending={rows
              .filter(r => r.application.status === 'pending')
              .map(r => ({ application: r.application, profile: r.profile, badges: r.badges }))}
            onChanged={load}
            onDecide={handleDecide}
          />
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="Etapa 02 — Briefing"
        description="Texto e/ou arquivo, notificação aos aprovados"
      >
        <Stage02Briefing
          campaignId={campaign.id}
          campaignTitle={campaign.title}
          initialBriefing={campaign.briefing}
          initialBriefingFileUrl={campaign.briefingFileUrl ?? null}
          deliveryCount={campaign.deliveryCount ?? 1}
          participants={approved.map(r => ({
            userId: r.application.userId,
            fullName: r.profile?.fullName ?? null,
            email: r.profile?.email ?? null,
          }))}
          onSaved={load}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Etapa 03 — Datas de entrega"
        description="Atribuir prazo de entrega do vídeo a cada criador"
      >
        <Stage03DeliveryDates
          rows={approved.map(r => ({
            application: r.application,
            profile: r.profile,
            deliveries: r.deliveries,
          }))}
          onSetDate={handleDeliveryDate}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Etapa 04 — Análise de entregáveis"
        description="Aprovar vídeos ou pedir correção"
      >
        <Stage04ReviewDeliverables
          rows={approved.map(r => ({
            application: r.application,
            profile: r.profile,
            deliveries: r.deliveries,
          }))}
          campaignTitle={campaign.title}
          revisionsByDelivery={revisionsByDelivery}
          onChanged={load}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Etapa 05 — Agenda de publicação"
        description="Data e plataforma de cada publicação aprovada"
      >
        <Stage05PublicationSchedule
          rows={approved.map(r => ({
            application: r.application,
            profile: r.profile,
            deliveries: r.deliveries,
          }))}
          campaignTitle={campaign.title}
          onChanged={load}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Etapa 06 — Análise de publicações"
        description="Confirmar publicação, pedir reenvio ou desclassificar"
      >
        <Stage06ReviewPublications
          rows={approved.map(r => ({
            application: r.application,
            profile: r.profile,
            deliveries: r.deliveries,
          }))}
          campaignTitle={campaign.title}
          publicationRevisionsByDelivery={publicationRevisionsByDelivery}
          onChanged={load}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Etapa 07 — CSV para a marca"
        description="Exportar planilha de participantes e publicações confirmadas"
      >
        <Stage07ExportCSV
          campaignId={campaign.id}
          rows={approved.map(r => ({
            application: r.application,
            profile: r.profile,
            deliveries: r.deliveries,
          }))}
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Etapa 08 — Relatório final"
        description="Abrir relatório imprimível com bignumbers e gráficos"
      >
        <Stage08Report campaignId={campaign.id} />
      </CollapsibleSection>

      {/* Participantes aprovados (saldo) */}
      <CollapsibleSection
        title="Participantes aprovados — saldos"
        description="Gerar e liberar cachê dos criadores aprovados"
      >
        {approved.length === 0 ? (
          <p className="text-sm text-text-secondary text-center py-6">
            Nenhum participante aprovado. Aprove candidaturas para liberar saldos.
          </p>
        ) : (
          <div className="space-y-3">
            {approved.map(row => (
              <ParticipantRow
                key={row.application.id}
                row={row}
                creditAmount={computeCreditAmount(row, campaign.cache, campaign.deliveryCount ?? 1)}
                hasCache={campaign.hasCache && campaign.cache > 0}
                onCreate={() => handleCreate(row.application.userId)}
                onRelease={row.credit ? () => handleRelease(row.credit!.id) : undefined}
              />
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* Histórico e auditoria */}
      <CampaignAuditLog
        campaign={campaign}
        schedule={readiness?.schedule ?? []}
        isMasterAdmin={user?.role === 'admin'}
        onReverted={load}
      />

      {others.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold mb-4">Outras candidaturas</h2>
          <div className="space-y-3">
            {others.map(row => (
              <div
                key={row.application.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-background border border-border"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={row.profile?.photoUrl} name={row.profile?.fullName || ''} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-sm truncate">{row.profile?.fullName || 'Sem nome'}</p>
                      <PlanMiniBadge plan={row.plan} userId={row.application.userId} />
                    </div>
                    <p className="text-xs text-text-secondary truncate">{row.profile?.email}</p>
                  </div>
                </div>
                {row.application.status === 'pending' ? (
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" variant="secondary" onClick={() => handleDecide(row.application.id, 'rejected')}>
                      Rejeitar
                    </Button>
                    <Button size="sm" onClick={() => handleDecide(row.application.id, 'approved')}>
                      Aprovar
                    </Button>
                  </div>
                ) : (
                  <Badge variant="default">Rejeitado</Badge>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/*
        Zona de perigo. Antes o "Excluir" ficava na listagem, colado no "Editar",
        e o modal não dizia sequer o nome da campanha — era um toque errado de
        distância de apagar campanha, inscrições, entregas e financeiro.
        Agora: fica aqui no fundo do painel, exige digitar o título, mostra o que
        será arquivado e é reversível (migration 0040).
      */}
      {isMasterAdmin && (
        <Card className="border-red-500/30">
          <h2 className="text-lg font-semibold mb-1 text-red-400">Zona de perigo</h2>
          <p className="text-sm text-text-secondary mb-4">
            Arquivar tira a campanha da plataforma. Nada é apagado: candidaturas, entregas e
            financeiro ficam preservados e a campanha pode ser restaurada na lista de campanhas.
          </p>
          <Button variant="danger" size="sm" onClick={openArchive}>
            Arquivar campanha
          </Button>
        </Card>
      )}

      {archiveOpen && (
        <Modal isOpen onClose={() => setArchiveOpen(false)} title="Arquivar campanha">
          <p className="text-sm text-text-secondary mb-4">
            Você está arquivando <strong className="text-white">{campaign.title}</strong>. A campanha
            sai da plataforma, mas continua restaurável — nada é destruído.
          </p>

          {archiveImpact && (
            <div className="rounded-xl bg-background border border-border p-3 mb-4 text-sm space-y-1">
              <p className="text-text-secondary">Ficam preservados e voltam na restauração:</p>
              <ul className="text-text-secondary">
                <li>· {archiveImpact.applications} candidatura(s), {archiveImpact.approved} aprovada(s)</li>
                <li>· {archiveImpact.deliveries} entrega(s)</li>
                <li>· {archiveImpact.credits} crédito(s) de saldo liberado(s)</li>
              </ul>
            </div>
          )}

          <label className="text-sm text-text-secondary font-medium">
            Para confirmar, digite o título da campanha:
          </label>
          <Input
            value={archiveText}
            onChange={e => setArchiveText(e.target.value)}
            placeholder={campaign.title}
            className="mt-1.5"
          />

          {archiveError && <p className="text-sm text-red-400 mt-3">{archiveError}</p>}

          <div className="flex gap-3 mt-6">
            <Button variant="secondary" className="flex-1" onClick={() => setArchiveOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              disabled={archiving || archiveText.trim() !== campaign.title.trim()}
              onClick={handleArchive}
            >
              {archiving ? 'Arquivando...' : 'Arquivar'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ParticipantRow({
  row,
  creditAmount,
  hasCache,
  onCreate,
  onRelease,
}: {
  row: Row;
  creditAmount: CreditAmount;
  hasCache: boolean;
  onCreate: () => void;
  onRelease?: () => void;
}) {
  const { profile, credit } = row;
  // Desclassificado não recebe saldo novo nem liberação. Um saldo que já exista
  // (gerado antes da desclassificação) continua visível e sacável — o valor já
  // era devido; o que se fecha aqui é gerar/liberar dali em diante.
  const disqualified = !!row.application.disqualifiedAt;
  const multiDelivery = creditAmount.total > 1;
  const noneConfirmed = multiDelivery && creditAmount.confirmed === 0;
  const deliveriesLabel = `${creditAmount.confirmed}/${creditAmount.total} entregas`;

  return (
    <div className="p-4 rounded-xl bg-background border border-border space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar src={profile?.photoUrl} name={profile?.fullName || ''} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-medium text-sm truncate">{profile?.fullName || 'Sem nome'}</p>
              <PlanMiniBadge plan={row.plan} userId={row.application.userId} />
              {row.application.disqualifiedAt && <Badge variant="default">Desclassificado</Badge>}
            </div>
            <p className="text-xs text-text-secondary truncate">{profile?.email}</p>
            {credit && (
              <p className="text-xs text-text-secondary mt-1">
                {walletService.formatBRL(credit.amount)} ·{' '}
                {credit.status === 'processing' && <span className="text-yellow-400">Em processamento</span>}
                {credit.status === 'available' && <span className="text-green-400">Disponível para saque</span>}
                {credit.status === 'withdrawn' && <span className="text-text-secondary">Sacado</span>}
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-2 shrink-0 items-center">
          {hasCache ? (
            <>
              <Button
                size="sm"
                disabled={!!credit || disqualified || noneConfirmed}
                onClick={onCreate}
                variant={credit ? 'secondary' : 'primary'}
                title={
                  disqualified
                    ? 'Participante desclassificado nesta campanha'
                    : noneConfirmed
                      ? 'Nenhuma publicação confirmada na Etapa 06'
                      : multiDelivery
                        ? `Proporcional às publicações confirmadas na Etapa 06 (${deliveriesLabel})`
                        : undefined
                }
              >
                {credit
                  ? 'Saldo gerado'
                  : multiDelivery
                    ? `Gerar saldo (${walletService.formatBRL(creditAmount.amount)} · ${deliveriesLabel})`
                    : `Gerar saldo (${walletService.formatBRL(creditAmount.amount)})`}
              </Button>
              {credit && credit.status === 'processing' && onRelease && (
                <Button size="sm" onClick={onRelease} disabled={disqualified}>Liberar saque</Button>
              )}
              {credit && credit.status === 'available' && <Badge variant="success">Liberado</Badge>}
              {credit && credit.status === 'withdrawn' && <Badge variant="default">Sacado</Badge>}
            </>
          ) : (
            <span className="text-xs text-text-secondary italic">Campanha sem cachê</span>
          )}
          {hasCache && disqualified && !credit && (
            <span className="text-xs text-text-secondary italic">Desclassificado — sem saldo</span>
          )}
        </div>
      </div>

      {/* Entregas movidas para Stage03DeliveryDates / Stage04ReviewDeliverables / Stage05PublicationSchedule */}
    </div>
  );
}

function PlanMiniBadge({ plan, userId }: { plan: PlanId; userId: string }) {
  const { founderIds } = useFounderIds();
  const founder = founderIds.has(userId) ? <FounderBadge size="xs" /> : null;
  if (plan === 'free') return founder;
  const styles: Record<Exclude<PlanId, 'free'>, { bg: string; label: string; icon?: string }> = {
    monthly: { bg: 'bg-blue-500/20 text-blue-400', label: 'Mensal · 1x' },
    semester: { bg: 'bg-popline-pink/20 text-popline-light', label: 'Semestral · 2x' },
    yearly: { bg: 'bg-amber-500/20 text-amber-400', label: 'Anual · 5x' },
    lifetime: { bg: 'bg-gold/20 text-gold-light', label: 'Vitalício · 5x' },
  };
  const s = styles[plan];
  return (
    <>
      <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${s.bg}`}>
        {s.label}
      </span>
      {founder}
    </>
  );
}

