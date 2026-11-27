export type UserRole = 'creator' | 'admin' | 'campaign_admin';

export type AdminTab = 'assinaturas' | 'users' | 'ranking';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  createdAt: string;
  extraTabs: AdminTab[];
}

export interface AdminCampaignAssignment {
  adminId: string;
  campaignId: string;
  assignedAt: string;
  assignedBy: string | null;
}

export interface UserProfile {
  userId: string;
  fullName: string;
  email: string;
  whatsapp: string;
  photoUrl: string | null;
  bio: string;
  instagram: string;
  instagramFollowers: string;
  tiktok: string;
  tiktokFollowers: string;
  cep: string;
  state: string;
  city: string;
  neighborhood: string;
  address: string;
  onboardingComplete: boolean;
  pixKey: string | null;
  pixKeyType: PixKeyType | null;
  pixHolderName: string | null;
}

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

export interface Campaign {
  id: string;
  title: string;
  description: string;
  status: 'open' | 'in_progress' | 'completed';
  deadline: string | null;
  imageUrl: string | null;
  briefing: string | null;
  cache: number;
  deliveryCount: number;
  createdAt: string;
  hasCache: boolean;
  hasPermuta: boolean;
  permutaDescription: string | null;
  hasCommission: boolean;
  commissionPercentage: number | null;
  commissionDescription: string | null;
  // Campanha Convite (migration 0026): oculta dos usuários; entrada só via admin.
  // Definido na criação e imutável depois.
  isInvite: boolean;
  // Campanha Review (migration 0030): pública como a tradicional, mas categoria
  // POPline Creators Review — sub-aba própria + moldura roxa. Imutável após a criação.
  isReview: boolean;
  // Campanha Radar (migration 0035): pública como a Review, categoria POPline
  // Creators Radar — sub-aba própria + moldura laranja neon. Imutável após a criação.
  //
  // As três flags são a única verdade sobre categoria; o valor 'standard' | 'invite'
  // | 'review' | 'radar' é DERIVADO delas por getCampaignCategory() em
  // @/lib/campaign-categories. Não existe coluna de categoria no banco.
  isRadar: boolean;
  // Stages (migration 0015)
  currentStage?: CampaignStage;
  whatsappGroupLink?: string | null;
  briefingFileUrl?: string | null;
  stageHistory?: StageHistoryEntry[];
  stageUpdatedAt?: string;
  // Arquivamento (migration 0040): substitui o DELETE físico, que levava junto
  // candidaturas, entregas e financeiro via cascade. Só o master admin enxerga
  // campanha arquivada — para todo mundo mais ela some, como sumia antes.
  deletedAt?: string | null;
  // Admin designado (migration 0041): etiqueta de controle interno, texto livre
  // escrito pelo master admin. NÃO é permissão — quem controla acesso é
  // admin_campaign_assignments/can_manage_campaign. Null = sem designado.
  assignedAdminName?: string | null;
}

/** Quanta coisa uma campanha leva junto se for arquivada (RPC get_campaign_archive_impact). */
export interface CampaignArchiveImpact {
  title: string | null;
  applications: number;
  approved: number;
  deliveries: number;
  credits: number;
}

/** Contagem de candidaturas por campanha, agregada no Postgres (migration 0039). */
export interface CampaignApplicationCounts {
  total: number;
  approved: number;
  pending: number;
  rejected: number;
}

/** Estatísticas do dashboard admin, agregadas no Postgres (migration 0039). */
export interface AdminApplicationStats {
  total: number;
  approved: number;
  pending: number;
  rejected: number;
  byDay: { label: string; value: number }[];
}

export type CampaignStage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type StageHistoryEntry =
  | {
      action: 'completed';
      stage: number;
      at: string;
      by: string;
      note: string | null;
    }
  | {
      action: 'reverted';
      from_stage: number;
      to_stage: number;
      at: string;
      by: string;
      reason: string;
    };

export type StageTemporalStatus = 'on_track' | 'overdue' | 'extended' | 'done';

export interface CampaignStageScheduleEntry {
  stage: CampaignStage;
  dueDate: string;
  originalDueDate: string;
  extendedAt: string | null;
  extendedReason: string | null;
  completedAt: string | null;
  status: StageTemporalStatus;
}

export interface StageBlocker {
  code: string;
  message: string;
  count?: number;
}

export interface StageReadiness {
  currentStage: CampaignStage;
  nextStage: CampaignStage | null;
  ready: boolean;
  blockers: StageBlocker[];
  schedule: CampaignStageScheduleEntry[];
}

export interface CampaignNotice {
  id: string;
  campaignId: string;
  authorId: string;
  content: string;
  isGeneral: boolean;
  createdAt: string;
  isRead: boolean;
  readAt: string | null;
  recipients?: string[];
  readCount?: number;
}

export interface CampaignNoticeCounts {
  read: number;
  unread: number;
}

export interface CampaignTermAcceptance {
  id: string;
  userId: string;
  campaignId: string;
  termVersion: string;
  acceptedAt: string;
}

export type DeliverableStatus = 'pending' | 'approved' | 'needs_revision';
export type PublicationStatus = 'pending' | 'confirmed' | 'not_confirmed' | 'needs_resubmit';

export interface PublicationRevision {
  id: string;
  deliveryId: string;
  round: number;
  note: string | null;
  dueDate: string;
  revisedUrls: Record<string, string>;
  revisedAt: string | null;
  approvedAt: string | null;
  requestedAt: string;
  requestedBy: string | null;
}

export interface DeliveryRevision {
  id: string;
  deliveryId: string;
  round: number;
  note: string;
  dueDate: string;
  revisedUrl: string | null;
  revisedAt: string | null;
  approvedAt: string | null;
  requestedAt: string;
  requestedBy: string | null;
}

export interface CampaignDelivery {
  id: string;
  campaignId: string;
  userId: string;
  index: number;
  scheduledDate: string | null;
  contentUrl: string | null;
  // Stages (migration 0015)
  deliverableStatus?: DeliverableStatus;
  revisionNote?: string | null;
  revisionDueDate?: string | null;
  publicationUrl?: string | null;
  publicationUrls?: Record<string, string>;
  publicationStatus?: PublicationStatus;
  publicationDate?: string | null;
  publicationPlatform?: string | null;
  publicationPlatforms?: string[];
  publicationCaption?: string | null;
  publicationDueDate?: string | null;
  publicationConfirmedAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
}

export interface BalanceCredit {
  id: string;
  userId: string;
  campaignId: string;
  amount: number;
  status: 'processing' | 'available' | 'withdrawn';
  createdAt: string;
  releasedAt: string | null;
  consumedAmount: number;
}

export interface Withdrawal {
  id: string;
  userId: string;
  amount: number;
  pixKey: string;
  pixKeyType: PixKeyType;
  pixHolderName: string | null;
  profileNameSnapshot: string | null;
  status: 'requested' | 'paid' | 'flagged';
  createdAt: string;
  paidAt: string | null;
  flaggedAt: string | null;
  flagReason: string | null;
  consumedCredits: { creditId: string; amount: number }[];
}

export interface CampaignApplication {
  id: string;
  campaignId: string;
  userId: string;
  appliedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  // Stages (migration 0015)
  joinedWhatsappGroup?: boolean;
  joinedAt?: string | null;
  disqualifiedAt?: string | null;
  disqualificationReason?: string | null;
}

export interface SavedScript {
  id: string;
  userId: string;
  title: string;
  inputs: {
    mode: 'ugc' | 'personal';
    product?: string;
    format?: string;
    briefing: string;
    platform: string;
    duration: number;
    objective: string;
    tone: string;
    notes?: string;
  };
  variation: {
    title: string;
    beats: { label: string; time: string; content: string }[];
    caption: string;
    hashtags: string[];
  };
  refinementLevel: number;
  createdAt: string;
}

export type WorkshopStatus = 'available' | 'coming_soon';

export interface Workshop {
  id: string;
  title: string;
  expert: string | null;
  description: string;
  thumbnailUrl: string | null;
  position: number;
  createdAt: string;
  status: WorkshopStatus;
}

export interface WorkshopWithLessons extends Workshop {
  lessons: Lesson[];
}

export interface Lesson {
  id: string;
  workshopId: string;
  title: string;
  description: string;
  youtubeUrl: string;
  position: number;
  createdAt: string;
}

export interface LessonRating {
  userId: string;
  lessonId: string;
  stars: 1 | 2 | 3 | 4 | 5;
  updatedAt: string;
}

// ---- #CriarSemTigrinho ----

export type OppCategory = 'freelance' | 'agencias' | 'plataformas' | 'marcas' | 'ugc' | 'afiliados';

export interface Opportunity {
  id: string;
  name: string;
  categories: OppCategory[];
  logoUrl: string | null;
  shortDesc: string;
  fullDesc: string;
  url: string;
  position: number;
  published: boolean;
  createdAt: string;
}

export interface LessonComment {
  id: string;
  lessonId: string;
  userId: string;
  authorName: string;
  authorPhoto: string | null;
  content: string;
  createdAt: string;
}

export type PlanId = 'free' | 'monthly' | 'semester' | 'yearly' | 'lifetime';

export interface Subscription {
  userId: string;
  plan: PlanId;
  startedAt: string;
  expiresAt: string | null;
  assignedBy: 'system' | 'admin' | 'payment';
  kiwifySubscriptionId: string | null;
  paymentMethod: 'pix' | 'credit_card' | null;
}

export interface Payment {
  id: string;
  userId: string;
  kiwifyOrderId: string;
  plan: PlanId;
  amount: number;
  status: string;
  paymentMethod: string | null;
  capiEventId: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  createdAt: string;
}

export interface SubscriptionEvent {
  id: string;
  userId: string | null;
  eventType: string;
  kiwifyOrderId: string | null;
  plan: PlanId | null;
  amount: number | null;
  paymentMethod: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  createdAt: string;
}

export type AuthResult = {
  success: true;
  user: AuthUser;
} | {
  success: false;
  error: string;
};

export type RankingEntry = {
  rank: number;
  userId: string;
  fullName: string;
  photoUrl: string | null;
  plan: PlanId;
  totalPoints: number;
};

export type UserRankingStats = {
  monthlyRank: number | null;
  monthlyPoints: number;
  alltimeRank: number | null;
  alltimePoints: number;
  fullName: string;
  photoUrl: string | null;
  plan: PlanId;
};

// ---------------------------------------------------------------------------
// B2B — controle financeiro das campanhas (migration 0032, aba /admin/b2b)
// ---------------------------------------------------------------------------

export type B2BFinanceStatus = 'em_aberto' | 'finalizada';
export type B2BPaymentStatus = 'pendente' | 'parcial' | 'pago';

/**
 * Categoria de campanha. Derivada das flags is_invite/is_review/is_radar por
 * getCampaignCategory() em @/lib/campaign-categories — não existe como coluna.
 *
 * Os mesmos quatro valores são produzidos pelo `case` de campaign_type na view
 * b2b_finance_overview (migration 0035), por isso o B2B usa este mesmo tipo:
 * assim, acrescentar uma categoria quebra os Record anotados do B2B em
 * compilação em vez de silenciosamente cair no fallback 'standard'.
 */
export type CampaignCategory = 'standard' | 'invite' | 'review' | 'radar';

/** @deprecated Alias histórico — use CampaignCategory. */
export type B2BCampaignType = CampaignCategory;

/** Origem da data de encerramento exibida na tabela. */
export type B2BClosedSource = 'override' | 'stage' | 'status';

/**
 * Uma linha da view b2b_finance_overview, já convertida para camelCase e com
 * todos os numéricos coeridos para number (o PostgREST devolve `numeric` como
 * string).
 */
export interface B2BFinanceRow {
  campaignId: string;
  title: string;
  campaignStatus: Campaign['status'];
  currentStage: CampaignStage;
  deliveryCount: number;
  campaignType: B2BCampaignType;

  // --- preenchidos pelo admin ---
  payingCompany: string | null;
  agreedValue: number | null;
  /** Nº de creators combinado no contrato com a marca. Preenchido à mão. */
  contractedCreators: number | null;
  agreedPaymentDueDate: string | null;      // 'YYYY-MM-DD'
  companyPaymentEstimate: string | null;    // 'YYYY-MM-DD'
  companyPaymentStatus: B2BPaymentStatus;
  companyPaidValue: number;
  taxRate: number;                          // 0..100
  closedAtOverride: string | null;          // 'YYYY-MM-DD'
  financeStatus: B2BFinanceStatus;
  notes: string | null;
  financeUpdatedAt: string | null;
  /** Pacote de contratação ao qual a campanha pertence (migration 0050). */
  packageId: string | null;
  paymentRoute: B2BPaymentRoute;
  nfIssuedAt: string | null;                // 'YYYY-MM-DD'
  repasseDueDate: string | null;            // 'YYYY-MM-DD'
  repasseDoneAt: string | null;             // 'YYYY-MM-DD'
  /** POPline já transferiu ao PC (coluna "Status" da planilha). */
  repasseTransferred: boolean;
  /** "pgto. realizado" da planilha: quando a marca pagou. */
  companyLastPaymentAt: string | null;      // 'YYYY-MM-DD'
  /** Campanha original que esta complementa (migration 0051). */
  complementsCampaignId: string | null;

  // --- derivados do banco ---
  /** Valor pago já sem o imposto: o "V. repasse PC (V. líquido)" da planilha. */
  repasseNetValue: number;
  hasCache: boolean;
  cache: number;
  openedOn: string;                         // created_at no fuso de Brasília
  closedOn: string | null;
  closedSource: B2BClosedSource | null;
  creatorPaymentDeadline: string | null;    // closedOn + 60 dias
  eligibleParticipants: number;
  /** contratados − aptos. Positivo = faltou gente; negativo = entregou mais. */
  creatorsGap: number | null;
  creditedTotal: number;
  processingTotal: number;
  walletTotal: number;
  paidTotal: number;
  totalDueCreators: number;
  /** Cachê devido em campanha já concluída que ainda não virou crédito. */
  pendingToGenerate: number;
  netRevenue: number | null;
  companyOutstanding: number;
  marginValue: number | null;
  marginPct: number | null;
  companyPaidPct: number | null;
  companyPaymentMismatch: boolean;

  // --- insumos do termômetro de risco ---
  daysToCreatorDeadline: number | null;
  daysSinceClosed: number | null;
  daysToCompanyEstimate: number | null;
  daysToAgreedDue: number | null;
}

/** Campos editáveis. Só as chaves presentes são gravadas. */
export interface B2BFinancePatch {
  payingCompany?: string | null;
  agreedValue?: number | null;
  contractedCreators?: number | null;
  agreedPaymentDueDate?: string | null;
  companyPaymentEstimate?: string | null;
  companyPaymentStatus?: B2BPaymentStatus;
  companyPaidValue?: number | null;
  taxRate?: number | null;
  closedAtOverride?: string | null;
  financeStatus?: B2BFinanceStatus;
  notes?: string | null;
  packageId?: string | null;
  paymentRoute?: B2BPaymentRoute;
  nfIssuedAt?: string | null;
  repasseDueDate?: string | null;
  repasseDoneAt?: string | null;
  repasseTransferred?: boolean;
  companyLastPaymentAt?: string | null;
  complementsCampaignId?: string | null;
}

/**
 * Por onde o dinheiro da marca entra.
 * - popline: cai na conta do POPline, que retém o imposto e repassa ao PC.
 * - direto:  cai direto na conta do POPline Creators, sem imposto.
 * - interna: campanha do próprio POPline (cupom PL, Portal POPline): o POPline
 *            paga o PC, sem imposto.
 */
export type B2BPaymentRoute = 'popline' | 'direto' | 'interna';

/**
 * Onde o dinheiro está agora — as cores da planilha do financeiro.
 * - aguardando_contratante: a marca ainda não pagou (linha branca, sem repasse).
 * - na_popline:            pago ao POPline, falta repassar (branca com repasse).
 * - recebido_pc:           repassado ao POPline Creators (vermelho claro).
 * - direto_pc:             caiu direto na conta do PC (verde, "Caiu Nubank").
 */
export type B2BMoneyFlow = 'aguardando_contratante' | 'na_popline' | 'recebido_pc' | 'direto_pc';

/** Pacote de contratação (tabela b2b_packages). */
export interface B2BPackage {
  id: string;
  name: string;
  contractingCompany: string | null;
  totalValue: number | null;
  notes: string | null;
}

export interface B2BPackagePatch {
  name?: string;
  contractingCompany?: string | null;
  totalValue?: number | null;
  notes?: string | null;
}

/** Reconciliação nível plataforma (view b2b_finance_platform). */
export interface B2BPlatformMeta {
  paidTotalAll: number;
  paidAttributed: number;
  /** Pago de verdade mas sem campanha de origem (crédito apagado após o saque). */
  paidUnattributed: number;
}

export interface B2BFinanceTotals {
  campaigns: number;
  finalizadas: number;
  emAberto: number;

  creditedTotal: number;
  processingTotal: number;
  walletTotal: number;
  paidTotal: number;

  agreedTotal: number;
  netRevenueTotal: number;
  companyPaidTotal: number;
  companyOutstandingTotal: number;
  paymentPago: number;
  paymentParcial: number;
  paymentPendente: number;
  paymentOverdue: number;

  /** Pago pela marca ao POPline e ainda não repassado ao PC (líquido). */
  poplineHoldingTotal: number;
  /** Já na conta do POPline Creators: repassado pelo POPline ou pago direto. */
  pcReceivedTotal: number;

  /** Campanhas com cachê já gerado e empresa ainda devendo: exposição de caixa. */
  exposedRevenueTotal: number;
  exposedCampaigns: number;
  exposedCommittedTotal: number;

  eligibleTotal: number;
  contractedTotal: number;
  dueCreatorsTotal: number;
  /** Soma do cachê a gerar em campanhas concluídas, e quantas são. */
  pendingToGenerateTotal: number;
  pendingToGenerateCampaigns: number;

  marginTotal: number;
  marginPct: number | null;
  companyPaidPct: number | null;

  // --- Resultado: só campanhas que já pagaram (ver campaignResult) ---
  /** Recebido das empresas já descontado o imposto de cada campanha. */
  realizedNetRevenueTotal: number;
  /** Custo com creators (aptos × cachê) das campanhas que já pagaram. */
  resultCostTotal: number;
  /** Recebido líquido − custo dessas campanhas. */
  resultTotal: number;
  /** Resultado sobre o recebido bruto. Null se nada entrou. */
  resultPct: number | null;
  /** Quanto do cachê previsto já virou crédito. Null se nada é devido. */
  creditedPct: number | null;
}

export type B2BRiskBand = 'baixo' | 'atencao' | 'alto' | 'critico';

export interface B2BRiskAssessment {
  score: number;            // 0..100
  band: B2BRiskBand;
  reasons: string[];
}
