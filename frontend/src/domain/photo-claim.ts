/**
 * 照片认领候选 · 封袋补证领域逻辑（纯函数，不依赖 Vue / DOM）。
 *
 * 业务规则：
 * 1. 照片候选按「袋号 + 拍摄时段（上午/下午）」检索；同一袋号上午、下午各一张。
 * 2. 同一张照片只能被一份成袋凭证（封袋补证清单行）认领；认领在一次同步
 *    read-modify-write 内完成「检查唯一有效认领 → 落账」，并发/重复操作只有一次合法认领。
 * 3. 认领结果回写封袋补证清单；负责人只能凭「当前有效」的照片凭据确认签封，
 *    已被更正转出 / 退还的旧凭据不能用于签封。
 * 4. 经办提交实际拍摄记录且核验通过（袋号、时段、拍摄时间一致）即触发错属更正：
 *    P2 从误领凭证转出，转给持有拍摄凭据的一袋；两位经办都能查到更正与自己原单的处理状态。
 * 5. 候选失效（更正转出 / 退还）后系统不会自动顺延到下一张照片，原袋仍可手动重新选片补证。
 */

export const CLAIM_SCHEMA = 1
export const PERIODS = ['上午', '下午'] as const
export type Period = (typeof PERIODS)[number]

export const OPERATORS = ['甲', '乙', '负责人'] as const
export type Operator = (typeof OPERATORS)[number]

/** 候选照片的认领状态（查询结果必须区分）。 */
export type CandidateClaimStatus =
  | '未认领'
  | '已认领'
  | '争议中'
  | '已更正转移'
  | '已退还'

/** 一条认领记录在台账中的状态。 */
export type ClaimLineStatus = '有效' | '冲突' | '已转出' | '已退还'

export type ClaimSource = '手动认领' | '更正转移' | '退还后认领'

export type VoucherSealStatus = '待签封' | '已签封'
export type SupplementStatus = '待补证' | '已补证' | '已签封'

export interface PhotoCandidate {
  photoId: string
  /** 照片上登记/关联的袋号，例如 B11。 */
  bagNo: string
  period: Period
  /** 拍摄时间，格式 YYYY-MM-DD HH:mm。 */
  shotAt: string
  /** 拍摄对象说明。 */
  title: string
  direction?: string
  /** 实际拍摄人（拍摄记录核验用）。 */
  shooter?: string
}

/** 成袋凭证：封袋补证清单中的一行，对应一位经办手里的原袋/原单。 */
export interface BagVoucher {
  voucherId: string
  /** 封袋记录编号（成袋凭证号）。 */
  bagCode: string
  /** 袋号。 */
  bagNo: string
  /** 经办袋员。 */
  handler: string
  sealStatus: VoucherSealStatus
  supplementStatus: SupplementStatus
  /** 当前有效认领（ClaimRecord.claimId）；失效后清空。 */
  activeClaimId: string | null
  sealNo: string | null
  sealConfirmedAt: string | null
  sealConfirmer: string | null
  remark: string
}

export interface ClaimRecord {
  claimId: string
  photoId: string
  voucherId: string
  bagNo: string
  operator: string
  status: ClaimLineStatus
  source: ClaimSource
  at: string
  revision: number
  /** 导致该认领失效的更正单 / 退还说明。 */
  correctionId?: string
  note?: string
}

export interface ShootingRecord {
  recordId: string
  photoId: string
  operator: string
  bagNo: string
  period: Period
  shotAt: string
  /** 实际拍摄记录原文。 */
  content: string
  evidenceSealNo?: string
  submittedAt: string
  verified: boolean
  mismatches: string[]
}

export type CorrectionStatus = '证据成立·已转移' | '待裁定' | '已驳回'

export interface CorrectionCase {
  correctionId: string
  photoId: string
  recordId: string
  fromVoucherId: string
  toVoucherId: string
  fromOperator: string
  toOperator: string
  status: CorrectionStatus
  at: string
  resolvedAt?: string
  reason: string
}

export type EventKind =
  | 'photo'
  | 'open'
  | 'claim'
  | 'conflict'
  | 'evidence'
  | 'correction'
  | 'release'
  | 'writeback'
  | 'seal'
  | 'system'

export interface LedgerEvent {
  eventId: string
  at: string
  actor: string
  kind: EventKind
  action: string
  detail: string
  photoId?: string
  voucherId?: string
}

export type WriteBackKind = '认领回写' | '更正回写' | '退还回写' | '签封确认'

export interface WriteBack {
  writeBackId: string
  at: string
  voucherId: string
  photoId: string
  bagNo: string
  kind: WriteBackKind
  summary: string
}

export interface ClaimState {
  schema: number
  revision: number
  currentOperator: Operator | string
  photos: PhotoCandidate[]
  vouchers: BagVoucher[]
  claims: ClaimRecord[]
  records: ShootingRecord[]
  corrections: CorrectionCase[]
  events: LedgerEvent[]
  writeBacks: WriteBack[]
  seq: number
}

export interface CommandResult {
  ok: boolean
  code?: string
  message: string
  claimId?: string
  correctionId?: string
  recordId?: string
  writeBackId?: string
  sealNo?: string
  idempotent?: boolean
  transferred?: boolean
}

export interface CandidateFilter {
  bagNo?: string
  period?: string
  status?: string
  keyword?: string
}

export interface CandidateView extends PhotoCandidate {
  claimStatus: CandidateClaimStatus
  /** 列表上可直接辨认的状态文案，含「已被使用」。 */
  statusLabel: string
  used: boolean
  activeClaim: ClaimRecord | null
  ownerOperator: string | null
  ownerVoucherId: string | null
  ownerBagCode: string | null
  latestCorrection: CorrectionCase | null
}

export interface VoucherView extends BagVoucher {
  activePhoto: PhotoCandidate | null
  activeClaim: ClaimRecord | null
  relatedCorrections: CorrectionCase[]
  canConfirmSeal: boolean
  /** 该凭证与 P2 争议相关的一句话状态。 */
  disputeHeadline: string
}

export interface HandlerStatus {
  operator: string
  voucher: BagVoucher
  voucherView: VoucherView
  /** 该经办能否继续处理自己的原单（封袋确认前始终可以补证）。 */
  canProcessOriginal: boolean
  /** 与 P2 的关系状态码。 */
  p2State:
    | 'held'
    | 'transferred-away'
    | 'received-transfer'
    | 'claimed-after-release'
    | 'evidence-pending'
    | 'wait-release'
    | 'released-claimable'
    | 'released'
    | 'unrelated'
  headline: string
  nextAction: string
  corrections: CorrectionCase[]
}

export interface ReverseLookup {
  photo: PhotoCandidate
  candidate: CandidateView
  current: {
    claimId: string
    voucherId: string
    bagCode: string
    bagNo: string
    handler: string
    source: ClaimSource
    at: string
  } | null
  seal: {
    sealStatus: VoucherSealStatus
    sealNo: string | null
    confirmedAt: string | null
    confirmer: string | null
  } | null
  claimHistory: ClaimRecord[]
  corrections: CorrectionCase[]
  records: ShootingRecord[]
  writeBacks: WriteBack[]
  events: LedgerEvent[]
}

/* ------------------------------------------------------------------ */
/* 时间工具                                                            */
/* ------------------------------------------------------------------ */

export function formatStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function compactDay(stamp: string): string {
  return stamp.replace(/[^0-9]/g, '').slice(0, 8)
}

function minuteOf(stamp: string): number | null {
  // 支持 YYYY-MM-DD HH:mm
  const m = stamp.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  if (!m) return null
  return Number(m[2]) * 44640 + Number(m[3]) * 1440 + Number(m[4]) * 60 + Number(m[5])
}

function normalizePeriod(value?: string): Period | '' {
  const v = (value ?? '').trim()
  if (v === '上午' || v === 'am' || v === 'AM' || v === 'morning') return '上午'
  if (v === '下午' || v === 'pm' || v === 'PM' || v === 'afternoon') return '下午'
  return ''
}

/* ------------------------------------------------------------------ */
/* 场景播种：B11 上午 P1 / 下午 P2，甲已先认领 P2，乙持拍摄记录          */
/* ------------------------------------------------------------------ */

export function buildSeedState(): ClaimState {
  const state: ClaimState = {
    schema: CLAIM_SCHEMA,
    revision: 1,
    currentOperator: '甲',
    photos: [
      {
        photoId: 'P1',
        bagNo: 'B11',
        period: '上午',
        shotAt: '2026-12-04 09:06',
        title: 'B11 封袋上午留证：袋号与封签特写',
        direction: '袋口正面',
        shooter: '甲',
      },
      {
        photoId: 'P2',
        bagNo: 'B11',
        period: '下午',
        shotAt: '2026-12-04 15:42',
        title: 'B11 封袋下午留证：袋身与封签',
        direction: '袋身侧面',
        shooter: '乙',
      },
      {
        photoId: 'P3',
        bagNo: 'B12',
        period: '上午',
        shotAt: '2026-12-04 09:31',
        title: 'B12 封袋上午留证',
        direction: '袋口正面',
        shooter: '丙',
      },
      {
        photoId: 'P4',
        bagNo: 'B12',
        period: '下午',
        shotAt: '2026-12-04 16:10',
        title: 'B12 封袋下午留证',
        direction: '袋身侧面',
        shooter: '丙',
      },
    ],
    vouchers: [
      {
        voucherId: 'V-B11-J',
        bagCode: 'BAG-1101',
        bagNo: 'B11',
        handler: '甲',
        sealStatus: '待签封',
        supplementStatus: '已补证',
        activeClaimId: 'CLM-P2-J',
        sealNo: null,
        sealConfirmedAt: null,
        sealConfirmer: null,
        remark: '甲经手的 B11 原袋（上午封袋批次）；补证时按 B11+下午 误选了 P2，封袋确认尚未完成。',
      },
      {
        voucherId: 'V-B11-Y',
        bagCode: 'BAG-1102',
        bagNo: 'B11',
        handler: '乙',
        sealStatus: '待签封',
        supplementStatus: '待补证',
        activeClaimId: null,
        sealNo: null,
        sealConfirmedAt: null,
        sealConfirmer: null,
        remark: '乙经手的 B11 原袋（下午封袋批次）；乙持有 P2 的实际拍摄记录，封袋确认尚未完成。',
      },
      {
        voucherId: 'V-B12-C',
        bagCode: 'BAG-1201',
        bagNo: 'B12',
        handler: '丙',
        sealStatus: '待签封',
        supplementStatus: '已补证',
        activeClaimId: 'CLM-P4-C',
        sealNo: null,
        sealConfirmedAt: null,
        sealConfirmer: null,
        remark: 'B12 袋常规补证，用于展示已有归属来源的追查。',
      },
    ],
    claims: [
      {
        claimId: 'CLM-P2-J',
        photoId: 'P2',
        voucherId: 'V-B11-J',
        bagNo: 'B11',
        operator: '甲',
        status: '有效',
        source: '手动认领',
        at: '2026-12-04 17:02',
        revision: 1,
        note: '甲按「B11 + 下午」检索后最先点开 P2 并提交认领申请。',
      },
      {
        claimId: 'CLM-P4-C',
        photoId: 'P4',
        voucherId: 'V-B12-C',
        bagNo: 'B12',
        operator: '丙',
        status: '有效',
        source: '手动认领',
        at: '2026-12-04 17:10',
        revision: 1,
      },
    ],
    records: [],
    corrections: [],
    events: [
      {
        eventId: 'EV-0001',
        at: '2026-12-04 09:06',
        actor: '现场拍照',
        kind: 'photo',
        action: '照片入库',
        detail: 'P1 拍摄入库：袋号 B11，拍摄时段 上午，拍摄时间 2026-12-04 09:06。',
        photoId: 'P1',
      },
      {
        eventId: 'EV-0002',
        at: '2026-12-04 15:42',
        actor: '现场拍照',
        kind: 'photo',
        action: '照片入库',
        detail: 'P2 拍摄入库：袋号 B11，拍摄时段 下午，拍摄时间 2026-12-04 15:42；实际拍摄人乙。',
        photoId: 'P2',
      },
      {
        eventId: 'EV-0003',
        at: '2026-12-04 09:31',
        actor: '现场拍照',
        kind: 'photo',
        action: '照片入库',
        detail: 'P3 拍摄入库：袋号 B12，拍摄时段 上午。',
        photoId: 'P3',
      },
      {
        eventId: 'EV-0004',
        at: '2026-12-04 16:10',
        actor: '现场拍照',
        kind: 'photo',
        action: '照片入库',
        detail: 'P4 拍摄入库：袋号 B12，拍摄时段 下午。',
        photoId: 'P4',
      },
      {
        eventId: 'EV-0005',
        at: '2026-12-04 17:01',
        actor: '甲',
        kind: 'open',
        action: '打开候选',
        detail: '甲在照片认领候选中按袋号 B11、下午时段检索，最先点开 P2。',
        photoId: 'P2',
      },
      {
        eventId: 'EV-0006',
        at: '2026-12-04 17:02',
        actor: '甲',
        kind: 'claim',
        action: '认领成立',
        detail: '甲提交 P2 认领：P2 → 成袋凭证 V-B11-J（BAG-1101），生成唯一有效认领 CLM-P2-J，并回写封袋补证清单。',
        photoId: 'P2',
        voucherId: 'V-B11-J',
      },
      {
        eventId: 'EV-0007',
        at: '2026-12-04 17:10',
        actor: '丙',
        kind: 'claim',
        action: '认领成立',
        detail: '丙认领 P4 → 成袋凭证 V-B12-C（BAG-1201），回写封袋补证清单。',
        photoId: 'P4',
        voucherId: 'V-B12-C',
      },
    ],
    writeBacks: [
      {
        writeBackId: 'WB-0001',
        at: '2026-12-04 17:02',
        voucherId: 'V-B11-J',
        photoId: 'P2',
        bagNo: 'B11',
        kind: '认领回写',
        summary: '候选 P2（B11·下午）认领成立，回写封袋补证清单 V-B11-J：当前有效照片 P2。',
      },
      {
        writeBackId: 'WB-0002',
        at: '2026-12-04 17:10',
        voucherId: 'V-B12-C',
        photoId: 'P4',
        bagNo: 'B12',
        kind: '认领回写',
        summary: '候选 P4（B12·下午）认领成立，回写封袋补证清单 V-B12-C：当前有效照片 P4。',
      },
    ],
    seq: 100,
  }
  return state
}

/* ------------------------------------------------------------------ */
/* 内部小工具                                                          */
/* ------------------------------------------------------------------ */

function fail(code: string, message: string): CommandResult {
  return { ok: false, code, message }
}

function nextId(state: ClaimState, prefix: string): string {
  state.seq += 1
  return `${prefix}-${String(state.seq).padStart(4, '0')}`
}

function stampOf(at?: string): string {
  return at && at.trim() ? at.trim() : formatStamp(new Date())
}

function addEvent(
  state: ClaimState,
  e: Omit<LedgerEvent, 'eventId'>,
): LedgerEvent {
  const event: LedgerEvent = { eventId: nextId(state, 'EV'), ...e }
  state.events.push(event)
  return event
}

function addWriteBack(state: ClaimState, w: Omit<WriteBack, 'writeBackId'>): WriteBack {
  const row: WriteBack = { writeBackId: nextId(state, 'WB'), ...w }
  state.writeBacks.push(row)
  return row
}

export function activeClaimOf(state: ClaimState, photoId: string): ClaimRecord | null {
  // 不变量：每张照片至多一条 status==='有效' 的认领。
  const active = state.claims.filter((c) => c.photoId === photoId && c.status === '有效')
  if (active.length > 1) {
    // 兜底：并发落账异常时取最新一条，并由认领命令的检查阻止新增。
    return active.sort((a, b) => b.revision - a.revision)[0] ?? null
  }
  return active[0] ?? null
}

export function latestClaimOf(state: ClaimState, photoId: string): ClaimRecord | null {
  const list = state.claims.filter((c) => c.photoId === photoId)
  if (!list.length) return null
  return [...list].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.revision - a.revision))[0]
}

/** 最近一条「归属线」记录（有效 / 已转出 / 已退还），忽略冲突尝试记录。 */
export function latestOwnershipClaimOf(state: ClaimState, photoId: string): ClaimRecord | null {
  const list = state.claims.filter((c) => c.photoId === photoId && c.status !== '冲突')
  if (!list.length) return null
  return [...list].sort((a, b) => b.revision - a.revision)[0]
}

function hasReleasedClaim(state: ClaimState, photoId: string, operator?: string): boolean {
  return state.claims.some(
    (c) => c.photoId === photoId && c.status === '已退还' && (!operator || c.operator === operator),
  )
}

export function photoById(state: ClaimState, photoId: string): PhotoCandidate | undefined {
  return state.photos.find((p) => p.photoId === photoId)
}

export function voucherById(state: ClaimState, voucherId?: string | null): BagVoucher | null {
  if (!voucherId) return null
  return state.vouchers.find((v) => v.voucherId === voucherId) ?? null
}

export function voucherForHandler(state: ClaimState, handler: string): BagVoucher | null {
  return state.vouchers.find((v) => v.handler === handler) ?? null
}

function resolveVoucher(
  state: ClaimState,
  voucherId: string | undefined,
  operator: string,
): BagVoucher | null {
  if (voucherId) return voucherById(state, voucherId)
  return voucherForHandler(state, operator)
}

/* ------------------------------------------------------------------ */
/* 查询：候选视图 + 筛选                                                */
/* ------------------------------------------------------------------ */

export function candidateViews(state: ClaimState, filter: CandidateFilter = {}): CandidateView[] {
  const bagQ = (filter.bagNo ?? '').trim()
  const periodQ = normalizePeriod(filter.period)
  const statusQ = (filter.status ?? '').trim()
  const keyword = (filter.keyword ?? '').trim().toLowerCase()

  const views = state.photos.map((photo) => {
    const activeClaim = activeClaimOf(state, photo.photoId)
    const latestCorrection =
      [...state.corrections].reverse().find((c) => c.photoId === photo.photoId) ?? null

    let claimStatus: CandidateClaimStatus = '未认领'
    let statusLabel = '未认领 · 可认领补证'
    let used = false
    if (activeClaim) {
      used = true
      if (activeClaim.source === '更正转移') {
        claimStatus = '已更正转移'
        statusLabel = `已更正转移 · 已被${activeClaim.operator}的凭证认领（已被使用）`
      } else {
        claimStatus = '已认领'
        statusLabel = `已认领 · 已被使用（${activeClaim.operator}）`
      }
    } else if (latestCorrection && latestCorrection.status === '待裁定') {
      claimStatus = '争议中'
      statusLabel = '争议中 · 拍摄记录更正待裁定'
    } else {
      const released = latestOwnershipClaimOf(state, photo.photoId)
      if (released && released.status === '已退还') {
        claimStatus = '已退还'
        statusLabel = `已退还 · 候选重新开放（原认领人 ${released.operator}）`
      }
    }

    const ownerVoucher = activeClaim ? voucherById(state, activeClaim.voucherId) : null

    return {
      ...photo,
      claimStatus,
      statusLabel,
      used,
      activeClaim,
      ownerOperator: activeClaim?.operator ?? null,
      ownerVoucherId: activeClaim?.voucherId ?? null,
      ownerBagCode: ownerVoucher?.bagCode ?? null,
      latestCorrection,
    }
  })

  return views
    .filter((c) => {
      if (bagQ && !c.bagNo.toLowerCase().includes(bagQ.toLowerCase())) return false
      if (periodQ && c.period !== periodQ) return false
      if (statusQ && c.claimStatus !== statusQ) return false
      if (keyword) {
        const hay = `${c.photoId} ${c.bagNo} ${c.title} ${c.shooter ?? ''}`.toLowerCase()
        if (!hay.includes(keyword)) return false
      }
      return true
    })
    .sort((a, b) => {
      if (a.bagNo !== b.bagNo) return a.bagNo.localeCompare(b.bagNo)
      const periodRank = (p: Period) => (p === '上午' ? 0 : 1)
      if (periodRank(a.period) !== periodRank(b.period)) return periodRank(a.period) - periodRank(b.period)
      return a.photoId.localeCompare(b.photoId)
    })
}

/** 验收入口：B11 + 下午 → 仅 P2，且带已使用状态。 */
export function queryAfternoonB11(state: ClaimState): CandidateView[] {
  return candidateViews(state, { bagNo: 'B11', period: '下午' })
}

export function voucherViews(state: ClaimState): VoucherView[] {
  return state.vouchers.map((voucher) => {
    const claim = voucher.activeClaimId
      ? state.claims.find((c) => c.claimId === voucher.activeClaimId && c.status === '有效') ?? null
      : null
    const photo = claim ? photoById(state, claim.photoId) ?? null : null
    const relatedCorrections = state.corrections.filter(
      (c) => c.fromVoucherId === voucher.voucherId || c.toVoucherId === voucher.voucherId,
    )
    const canConfirmSeal = Boolean(claim && photo && claim.status === '有效')

    let disputeHeadline = '当前无照片争议，可按清单流程补证、签封。'
    const p2Correction = relatedCorrections.find((c) => c.photoId === 'P2')
    const p2Active = claim?.photoId === 'P2'
    if (p2Correction) {
      if (p2Correction.status === '证据成立·已转移') {
        if (p2Correction.toVoucherId === voucher.voucherId) {
          disputeHeadline = `P2 错属更正成立：已凭乙的拍摄记录转入本凭证（更正单 ${p2Correction.correctionId}），当前有效凭据为 P2。`
        } else if (p2Correction.fromVoucherId === voucher.voucherId) {
          disputeHeadline = `P2 错属更正成立：原认领已转出至 ${p2Correction.toOperator} 的凭证（更正单 ${p2Correction.correctionId}）；本原单仍可重新选片补证，系统不会自动换片。`
        }
      } else if (p2Correction.status === '待裁定') {
        disputeHeadline = `P2 拍摄记录更正待裁定（${p2Correction.correctionId}）；裁定前原认领仍然有效。`
      } else {
        disputeHeadline = `P2 更正申请已驳回（${p2Correction.correctionId}），维持当前归属。`
      }
    } else if (p2Active) {
      disputeHeadline = `本凭证当前有效照片为 P2（${claim?.claimId}）；若其他经办提交拍摄记录证明错属，将进入更正流程。`
    } else if (voucher.handler === '乙') {
      disputeHeadline = '乙的原单尚未取得 P2；可提交实际拍摄记录发起错属更正，或等待甲退还后认领 P2。'
    }

    return { ...voucher, activePhoto: photo, activeClaim: claim, relatedCorrections, canConfirmSeal, disputeHeadline }
  })
}

/** 两位经办（甲、乙）回原单后的处理状态：区分「已转给有凭据的一袋」与「等甲退还后乙才能办」。 */
export function handlerStatuses(state: ClaimState): HandlerStatus[] {
  return ['甲', '乙'].map((operator) => {
    const voucher = voucherForHandler(state, operator)
    const view = voucher ? voucherViews(state).find((v) => v.voucherId === voucher.voucherId)! : null
    const corrections = state.corrections.filter(
      (c) => c.fromOperator === operator || c.toOperator === operator,
    )
    const p2 = activeClaimOf(state, 'P2')
    const p2Correction = [...state.corrections].reverse().find((c) => c.photoId === 'P2') ?? null

    let p2State: HandlerStatus['p2State'] = 'unrelated'
    let headline = ''
    let nextAction = ''
    let canProcessOriginal = true

    if (operator === '甲') {
      if (p2 && p2.operator === '甲' && p2.status === '有效') {
        if (p2Correction?.status === '待裁定') {
          p2State = 'evidence-pending'
          headline = '乙已提交 P2 拍摄记录，更正待裁定；你对 P2 的认领暂时仍有效。'
          nextAction = '可等待裁定，或主动「退还 P2」让乙直接办理；你的原单始终可以继续补证。'
        } else {
          p2State = 'held'
          headline = '你已认领 P2（CLM-P2-J），它是你原单当前唯一有效凭据；双方封袋确认均未完成。'
          nextAction = '可继续确认签封；若乙的拍摄记录证明错属，P2 将被更正转出，届时请回到封袋补证清单手动重选照片（如上午的 P1）。'
        }
      } else if (p2Correction?.status === '证据成立·已转移' && p2Correction.fromOperator === '甲') {
        p2State = 'transferred-away'
        canProcessOriginal = voucher?.sealStatus !== '已签封'
        headline = `更正已生效：P2 已转给持有拍摄凭据的乙（凭证 ${p2Correction.toVoucherId}，更正单 ${p2Correction.correctionId}），你不能再用 P2 处理原单。`
        nextAction = '回到「封袋补证清单」对 BAG-1101 重新选片：手动挑中 B11 上午的 P1 完成补证，再由负责人凭 P1 确认签封。系统不会自动把下一张照片塞给你。'
      } else if (hasReleasedClaim(state, 'P2', '甲')) {
        p2State = 'released'
        headline = '你已主动退还 P2，候选重新开放；P2 不再属于你的原单。'
        nextAction = '如仍需补证，可在候选列表重新认领，或从封袋清单改选 P1 等其他照片。'
      } else {
        p2State = 'unrelated'
        headline = 'P2 当前不在你的凭证下。'
        nextAction = '可在封袋补证清单中选择一张未失效的照片继续补证。'
      }
    } else {
      // 乙
      if (p2 && p2.operator === '乙' && p2.status === '有效') {
        if (p2.source === '更正转移') {
          p2State = 'received-transfer'
          headline = `P2 已凭你的实际拍摄记录更正转给你的凭证 ${voucher?.voucherId}（${voucher?.bagCode}），当前有效凭据成立。`
          nextAction = '请负责人返回后切换到「负责人」身份，凭当前有效凭据 P2 确认签封；照片记录可反查你的袋与签封事实。'
        } else {
          p2State = 'claimed-after-release'
          headline = `P2 已在候选开放后由你的凭证 ${voucher?.voucherId}（${voucher?.bagCode}）有效认领（${p2.source}），当前凭据成立。`
          nextAction = '请负责人凭当前有效凭据 P2 确认签封；照片记录可反查你的袋与签封事实。'
        }
      } else if (p2Correction?.status === '待裁定' && p2Correction.toOperator === '乙') {
        p2State = 'evidence-pending'
        headline = '你的 P2 拍摄记录已提交并生成更正单，等待核验/裁定；裁定成立前 P2 仍挂在甲的凭证下。'
        nextAction = '核验通过会直接把 P2 转给你；若更正被驳回，则必须等甲主动退还 P2 后你才能认领办理。'
      } else if (p2Correction?.status === '已驳回' && p2Correction.toOperator === '乙') {
        p2State = 'wait-release'
        headline = '你的错属更正申请被驳回，P2 仍在甲的凭证下，当前你不能直接办理 P2。'
        nextAction = '请甲在封袋补证清单或 P2 追查页执行「退还认领」；退还后 P2 回到候选池，你再按 B11+下午 认领办理。'
      } else if (!p2 && hasReleasedClaim(state, 'P2')) {
        p2State = 'released-claimable'
        headline = '甲已退还 P2，P2 回到未认领候选池，你现在可以认领。'
        nextAction = '在候选列表按 B11+下午 找到 P2，点击「认领补证」绑定到你的原单 BAG-1102，随后确认签封。'
      } else if (p2 && p2.operator === '甲') {
        p2State = 'unrelated'
        headline = 'P2 目前被甲的凭证认领，你手里的实际拍摄记录与该归属冲突。'
        nextAction = '打开 P2 的「提交拍摄记录」，录入你的实际拍摄记录（袋号 B11、下午 15:42、封签号 SF-Y-02）；核验通过后 P2 将更正转给你，也可协调甲先退还。'
      } else {
        p2State = 'unrelated'
        headline = 'P2 当前无有效认领。'
        nextAction = '可直接认领 P2 补证。'
      }
    }

    return {
      operator,
      voucher: voucher!,
      voucherView: view!,
      canProcessOriginal: canProcessOriginal && voucher?.sealStatus !== '已签封',
      p2State,
      headline,
      nextAction,
      corrections,
    }
  })
}

export function reverseLookup(state: ClaimState, photoId: string): ReverseLookup | null {
  const photo = photoById(state, photoId)
  if (!photo) return null
  const candidate = candidateViews(state, { keyword: photoId }).find((c) => c.photoId === photoId) ?? null
  const active = activeClaimOf(state, photoId)
  const voucher = active ? voucherById(state, active.voucherId) : null
  return {
    photo,
    candidate: candidate!,
    current: active && voucher
      ? {
          claimId: active.claimId,
          voucherId: voucher.voucherId,
          bagCode: voucher.bagCode,
          bagNo: voucher.bagNo,
          handler: voucher.handler,
          source: active.source,
          at: active.at,
        }
      : null,
    seal: voucher
      ? {
          sealStatus: voucher.sealStatus,
          sealNo: voucher.sealNo,
          confirmedAt: voucher.sealConfirmedAt,
          confirmer: voucher.sealConfirmer,
        }
      : null,
    claimHistory: state.claims.filter((c) => c.photoId === photoId).sort((a, b) => (a.at < b.at ? 1 : -1)),
    corrections: state.corrections.filter((c) => c.photoId === photoId),
    records: state.records.filter((r) => r.photoId === photoId),
    writeBacks: state.writeBacks.filter((w) => w.photoId === photoId),
    events: state.events.filter((e) => e.photoId === photoId).sort((a, b) => (a.at < b.at ? 1 : -1)),
  }
}

export function claimStats(state: ClaimState) {
  const views = candidateViews(state)
  return {
    photos: state.photos.length,
    unclaimed: views.filter((c) => !c.used).length,
    used: views.filter((c) => c.used).length,
    corrections: state.corrections.length,
    sealedVouchers: state.vouchers.filter((v) => v.sealStatus === '已签封').length,
    pendingVouchers: state.vouchers.filter((v) => v.sealStatus !== '已签封').length,
  }
}

/* ------------------------------------------------------------------ */
/* 动作：打开候选（留痕，对应「P2 先被甲点开」）                        */
/* ------------------------------------------------------------------ */

export function openCandidate(state: ClaimState, cmd: { photoId: string; operator?: string; at?: string }): CommandResult {
  const photo = photoById(state, cmd.photoId)
  if (!photo) return fail('PHOTO_NOT_FOUND', `没有找到照片候选 ${cmd.photoId}`)
  const actor = cmd.operator?.trim() || state.currentOperator || '经办'
  addEvent(state, {
    at: stampOf(cmd.at),
    actor,
    kind: 'open',
    action: '打开候选',
    detail: `${actor} 打开候选 ${photo.photoId}（袋号 ${photo.bagNo} · ${photo.period}）查看认领状态与归属来源。`,
    photoId: photo.photoId,
  })
  state.revision += 1
  return { ok: true, message: `已打开 ${photo.photoId}` }
}

/* ------------------------------------------------------------------ */
/* 动作：认领（并发安全的唯一有效凭证）                                 */
/* ------------------------------------------------------------------ */

export interface ClaimCommand {
  photoId: string
  /** 指定回写的成袋凭证；不传则取 operator 名下唯一原单。 */
  voucherId?: string
  operator: string
  at?: string
}

export function claimPhoto(state: ClaimState, cmd: ClaimCommand): CommandResult {
  const photo = photoById(state, cmd.photoId)
  if (!photo) return fail('PHOTO_NOT_FOUND', `没有找到照片候选 ${cmd.photoId}`)

  const operator = cmd.operator?.trim() || state.currentOperator
  const voucher = resolveVoucher(state, cmd.voucherId, operator)
  if (!voucher) {
    return fail(
      'VOUCHER_NOT_FOUND',
      `经办「${operator}」名下没有封袋补证凭证（原单），请先在封袋记录中建立/选择成袋凭证后再认领。`,
    )
  }

  const at = stampOf(cmd.at)
  const active = activeClaimOf(state, photo.photoId)

  // 已签封凭证的凭据锁定：签封后只能重复确认当前照片，不能换片或新增认领。
  if (voucher.sealStatus === '已签封') {
    const sealedClaim = voucher.activeClaimId
      ? state.claims.find((c) => c.claimId === voucher.activeClaimId && c.status === '有效')
      : null
    if (!sealedClaim || sealedClaim.photoId !== photo.photoId) {
      return fail(
        'VOUCHER_SEALED',
        `凭证 ${voucher.voucherId}（${voucher.bagCode}）已确认签封（封签号 ${voucher.sealNo ?? '—'}），签封后不能再认领或更换照片凭据；错属更正与退还只能在封袋确认前办理。`,
      )
    }
  }

  if (active) {
    if (active.voucherId === voucher.voucherId) {
      return {
        ok: true,
        idempotent: true,
        claimId: active.claimId,
        message: `照片 ${photo.photoId} 已在凭证 ${voucher.bagCode}（${voucher.voucherId}）的补证清单中：同一候选的合法认领只生效一次，不重复生成凭证。`,
      }
    }
    // 已有其他凭证的有效认领：本次并发/重复认领只能被拒绝，并留下冲突台账。
    const conflictId = nextId(state, 'CLM')
    state.claims.push({
      claimId: conflictId,
      photoId: photo.photoId,
      voucherId: voucher.voucherId,
      bagNo: photo.bagNo,
      operator,
      status: '冲突',
      source: '手动认领',
      at,
      revision: state.revision + 1,
      note: `并发/重复认领被拒绝：当前唯一有效凭证为 ${active.claimId}（${active.operator} · ${active.voucherId}）。`,
    })
    addEvent(state, {
      at,
      actor: operator,
      kind: 'conflict',
      action: '认领冲突被拒',
      detail: `${operator} 尝试认领 ${photo.photoId} → ${voucher.voucherId}，但该照片已被 ${active.operator} 的凭证 ${active.voucherId}（${active.claimId}）有效认领；同一照片只允许一份成袋凭证。`,
      photoId: photo.photoId,
      voucherId: voucher.voucherId,
    })
    state.revision += 1
    return fail(
      'PHOTO_ALREADY_CLAIMED',
      `认领失败：${photo.photoId}（${photo.bagNo}·${photo.period}）已被 ${active.operator} 的成袋凭证 ${active.voucherId}（${voucherByCode(state, active.voucherId) ?? active.voucherId}）认领（${active.at}）。同一张照片只能被一份成袋凭证认领；可「追查/反查」归属来源，或由持有实际拍摄记录的经办提交错属更正。`,
    )
  }

  const previous = latestOwnershipClaimOf(state, photo.photoId)
  const source: ClaimSource = previous && previous.status === '已退还' ? '退还后认领' : '手动认领'
  const claimId = nextId(state, 'CLM')
  state.claims.push({
    claimId,
    photoId: photo.photoId,
    voucherId: voucher.voucherId,
    bagNo: photo.bagNo,
    operator,
    status: '有效',
    source,
    at,
    revision: state.revision + 1,
  })
  voucher.activeClaimId = claimId
  if (voucher.sealStatus !== '已签封') voucher.supplementStatus = '已补证'

  const wb = addWriteBack(state, {
    at,
    voucherId: voucher.voucherId,
    photoId: photo.photoId,
    bagNo: photo.bagNo,
    kind: '认领回写',
    summary: `候选 ${photo.photoId}（${photo.bagNo}·${photo.period}）认领成立，回写封袋补证清单 ${voucher.voucherId}（${voucher.bagCode}，经办 ${voucher.handler}）：当前有效照片 ${photo.photoId}。`,
  })
  addEvent(state, {
    at,
    actor: operator,
    kind: 'claim',
    action: '认领成立',
    detail: `${operator} 认领 ${photo.photoId} → 成袋凭证 ${voucher.voucherId}（${voucher.bagCode}），生成唯一有效认领 ${claimId}，结果回写封袋补证清单（${wb.writeBackId}）。`,
    photoId: photo.photoId,
    voucherId: voucher.voucherId,
  })
  state.revision += 1

  return {
    ok: true,
    claimId,
    writeBackId: wb.writeBackId,
    message: `认领成功：${photo.photoId}（${photo.bagNo}·${photo.period}）已绑定到 ${operator} 的成袋凭证 ${voucher.voucherId}（${voucher.bagCode}），并回写封袋补证清单；该照片不会再被其他凭证认领。`,
  }
}

function voucherByCode(state: ClaimState, voucherId: string): string | null {
  const v = voucherById(state, voucherId)
  return v ? `${v.bagCode}（经办 ${v.handler}）` : null
}

/* ------------------------------------------------------------------ */
/* 动作：提交实际拍摄记录 → 核验 → 错属更正转移                         */
/* ------------------------------------------------------------------ */

export interface EvidenceCommand {
  photoId: string
  operator: string
  recordId?: string
  bagNo: string
  period: string
  shotAt: string
  content: string
  evidenceSealNo?: string
  at?: string
  /** 核验通过后是否立即执行更正转移，默认 true。 */
  autoCorrect?: boolean
}

export function verifyShootingRecord(
  photo: PhotoCandidate,
  input: Pick<EvidenceCommand, 'bagNo' | 'period' | 'shotAt' | 'content'>,
): { verified: boolean; mismatches: string[] } {
  const mismatches: string[] = []
  if (input.bagNo.trim() !== photo.bagNo) {
    mismatches.push(`袋号不一致：拍摄记录为「${input.bagNo.trim()}」，候选照片登记袋号为「${photo.bagNo}」`)
  }
  const period = normalizePeriod(input.period)
  if (!period) {
    mismatches.push(`拍摄时段无法识别：「${input.period}」（应为 上午/下午）`)
  } else if (period !== photo.period) {
    mismatches.push(`拍摄时段不一致：记录为「${period}」，候选为「${photo.period}」`)
  }
  const recMin = minuteOf(input.shotAt)
  const photoMin = minuteOf(photo.shotAt)
  if (recMin === null || photoMin === null) {
    mismatches.push('拍摄时间格式无法核对（应为 YYYY-MM-DD HH:mm）')
  } else if (Math.abs(recMin - photoMin) > 60) {
    mismatches.push(`拍摄时间偏差超过 60 分钟：记录 ${input.shotAt} / 照片 ${photo.shotAt}`)
  }
  if (!input.content.trim()) mismatches.push('缺少实际拍摄记录说明')
  return { verified: mismatches.length === 0, mismatches }
}

/** 内部：把照片的有效认领从 from 凭证转移到 to 凭证（更正）。 */
function transferOwnership(
  state: ClaimState,
  params: {
    photoId: string
    correctionId: string
    fromClaim: ClaimRecord
    toVoucher: BagVoucher
    at: string
    reason: string
  },
): ClaimRecord {
  const { photoId, correctionId, fromClaim, toVoucher, at, reason } = params
  fromClaim.status = '已转出'
  fromClaim.correctionId = correctionId
  fromClaim.note = `错属更正转出：${reason}`

  const fromVoucher = voucherById(state, fromClaim.voucherId)
  if (fromVoucher && fromVoucher.activeClaimId === fromClaim.claimId) {
    fromVoucher.activeClaimId = null
    if (fromVoucher.sealStatus !== '已签封') fromVoucher.supplementStatus = '待补证'
  }

  const newClaimId = nextId(state, 'CLM')
  const newClaim: ClaimRecord = {
    claimId: newClaimId,
    photoId,
    voucherId: toVoucher.voucherId,
    bagNo: state.photos.find((p) => p.photoId === photoId)?.bagNo ?? fromClaim.bagNo,
    operator: toVoucher.handler,
    status: '有效',
    source: '更正转移',
    at,
    revision: state.revision + 1,
    correctionId,
    note: `凭实际拍摄记录更正转入：${reason}`,
  }
  state.claims.push(newClaim)
  toVoucher.activeClaimId = newClaimId
  if (toVoucher.sealStatus !== '已签封') toVoucher.supplementStatus = '已补证'

  addWriteBack(state, {
    at,
    voucherId: fromClaim.voucherId,
    photoId,
    bagNo: fromClaim.bagNo,
    kind: '更正回写',
    summary: `错属更正：P2 原认领 ${fromClaim.claimId}（${fromClaim.operator} · ${fromClaim.voucherId}）转出（更正单 ${correctionId}）；原单回到待补证，不自动顺延照片。`,
  })
  addWriteBack(state, {
    at,
    voucherId: toVoucher.voucherId,
    photoId,
    bagNo: newClaim.bagNo,
    kind: '更正回写',
    summary: `错属更正：P2 已凭拍摄记录转入本凭证（新有效认领 ${newClaimId}，更正单 ${correctionId}），回写封袋补证清单。`,
  })
  addEvent(state, {
    at,
    actor: '系统/更正',
    kind: 'correction',
    action: '错属更正转移',
    detail: `${reason}；P2 由 ${fromClaim.operator} 的凭证 ${fromClaim.voucherId}（${fromClaim.claimId}，已转出）更正转给 ${toVoucher.handler} 的凭证 ${toVoucher.voucherId}（新有效认领 ${newClaimId}）。两位经办均可追查。`,
    photoId,
    voucherId: toVoucher.voucherId,
  })
  state.revision += 1
  return newClaim
}

export function submitShootingRecord(state: ClaimState, cmd: EvidenceCommand): CommandResult {
  const photo = photoById(state, cmd.photoId)
  if (!photo) return fail('PHOTO_NOT_FOUND', `没有找到照片候选 ${cmd.photoId}`)
  const operator = cmd.operator?.trim() || state.currentOperator
  const toVoucher = voucherForHandler(state, operator)
  if (!toVoucher) {
    return fail('VOUCHER_NOT_FOUND', `提交拍摄记录的经办「${operator}」名下没有原袋凭证，无法把 P2 更正到对应袋。`)
  }

  const at = stampOf(cmd.at)
  const recordId = cmd.recordId?.trim() || `REC-${photo.photoId}-${operator}-${String(state.seq + 1).padStart(4, '0')}`
  const { verified, mismatches } = verifyShootingRecord(photo, cmd)

  const record: ShootingRecord = {
    recordId,
    photoId: photo.photoId,
    operator,
    bagNo: cmd.bagNo.trim(),
    period: normalizePeriod(cmd.period) || (cmd.period as Period),
    shotAt: cmd.shotAt.trim(),
    content: cmd.content.trim(),
    evidenceSealNo: cmd.evidenceSealNo?.trim() || undefined,
    submittedAt: at,
    verified,
    mismatches,
  }
  state.records.push(record)
  addEvent(state, {
    at,
    actor: operator,
    kind: 'evidence',
    action: '提交实际拍摄记录',
    detail: `${operator} 提交拍摄记录 ${recordId} 指认 ${photo.photoId} 对应其手里的袋 ${toVoucher.bagCode}（袋号 ${toVoucher.bagNo}）；核验${verified ? '通过' : `未通过：${mismatches.join('；')}`}。`,
    photoId: photo.photoId,
    voucherId: toVoucher.voucherId,
  })

  const active = activeClaimOf(state, photo.photoId)
  const correctionId = nextId(state, 'COR')

  // 没有有效认领：记录留档，经办可直接认领。
  if (!active) {
    state.corrections.push({
      correctionId,
      photoId: photo.photoId,
      recordId,
      fromVoucherId: toVoucher.voucherId,
      toVoucherId: toVoucher.voucherId,
      fromOperator: operator,
      toOperator: operator,
      status: '待裁定',
      at,
      reason: '提交拍摄记录时该候选暂无有效认领。',
    })
    state.revision += 1
    return {
      ok: true,
      recordId,
      correctionId,
      transferred: false,
      message: `拍摄记录 ${recordId} 已登记；${photo.photoId} 当前没有有效认领，你可以直接在候选列表认领该照片办理原单。`,
    }
  }

  // 记录持有人就是当前有效认领人：无需更正。
  if (active.voucherId === toVoucher.voucherId) {
    state.corrections.push({
      correctionId,
      photoId: photo.photoId,
      recordId,
      fromVoucherId: active.voucherId,
      toVoucherId: toVoucher.voucherId,
      fromOperator: active.operator,
      toOperator: operator,
      status: '已驳回',
      at,
      resolvedAt: at,
      reason: '拍摄记录持有人与当前有效认领凭证一致，不存在错属。',
    })
    state.revision += 1
    return {
      ok: true,
      recordId,
      correctionId,
      transferred: false,
      message: `拍摄记录 ${recordId} 已登记；${photo.photoId} 当前有效认领本就在你的凭证下，无需更正。`,
    }
  }

  const fromVoucher = voucherById(state, active.voucherId)
  const reason = `拍摄记录 ${recordId} 证明 ${photo.photoId}（${photo.bagNo}·${photo.period}，拍摄时间 ${photo.shotAt}${record.evidenceSealNo ? `，封签号 ${record.evidenceSealNo}` : ''}）对应 ${operator} 手里的袋 ${toVoucher.bagCode}`

  if (verified && cmd.autoCorrect !== false) {
    const correction: CorrectionCase = {
      correctionId,
      photoId: photo.photoId,
      recordId,
      fromVoucherId: active.voucherId,
      toVoucherId: toVoucher.voucherId,
      fromOperator: active.operator,
      toOperator: operator,
      status: '证据成立·已转移',
      at,
      resolvedAt: at,
      reason,
    }
    state.corrections.push(correction)
    transferOwnership(state, { photoId: photo.photoId, correctionId, fromClaim: active, toVoucher, at, reason })
    state.revision += 1
    return {
      ok: true,
      recordId,
      correctionId,
      transferred: true,
      message: `拍摄记录 ${recordId} 核验通过（袋号、拍摄时段、拍摄时间一致），错属更正已生效：${photo.photoId} 已由 ${active.operator} 的凭证 ${active.voucherId} 转给持有拍摄凭据的 ${operator} 凭证 ${toVoucher.voucherId}。两位经办现在都能查到更正，甲的原单不会自动换片，可手动重选 P1 继续补证。`,
    }
  }

  // 核验未通过或显式要求人工裁定：挂起争议，等待裁定 / 退还。
  const correction: CorrectionCase = {
    correctionId,
    photoId: photo.photoId,
    recordId,
    fromVoucherId: active.voucherId,
    toVoucherId: toVoucher.voucherId,
    fromOperator: active.operator,
    toOperator: operator,
    status: '待裁定',
    at,
    reason: verified ? reason : `${reason}；但自动核验发现：${mismatches.join('；')}`,
  }
  state.corrections.push(correction)
  addEvent(state, {
    at,
    actor: '负责人',
    kind: 'correction',
    action: '更正申请待裁定',
    detail: `更正单 ${correctionId} 已建立，P2 维持 ${active.operator} 的有效认领；裁定成立后转移，或由 ${active.operator} 退还后 ${operator} 再办理。`,
    photoId: photo.photoId,
    voucherId: active.voucherId,
  })
  state.revision += 1
  return {
    ok: true,
    recordId,
    correctionId,
    transferred: false,
    message: `拍摄记录 ${recordId} 已提交，更正单 ${correctionId} 待裁定（${mismatches.length ? mismatches.join('；') : '等待负责人确认'}）。裁定成立前 P2 仍归 ${active.operator}；若驳回，需等 ${active.operator} 退还后 ${operator} 才能认领办理。`,
  }
}

/* ------------------------------------------------------------------ */
/* 动作：人工裁定更正（证据有出入时的兜底路径）                          */
/* ------------------------------------------------------------------ */

export interface AdjudicateCommand {
  correctionId: string
  decision: 'uphold' | 'reject'
  operator?: string
  at?: string
}

export function adjudicateCorrection(state: ClaimState, cmd: AdjudicateCommand): CommandResult {
  const correction = state.corrections.find((c) => c.correctionId === cmd.correctionId)
  if (!correction) return fail('CORRECTION_NOT_FOUND', `没有找到更正单 ${cmd.correctionId}`)
  const at = stampOf(cmd.at)
  const actor = cmd.operator?.trim() || state.currentOperator

  if (correction.status === '证据成立·已转移') {
    return { ok: true, idempotent: true, correctionId: correction.correctionId, message: `更正单 ${correction.correctionId} 已执行转移，无需重复裁定。` }
  }
  if (correction.status === '已驳回') {
    return { ok: true, idempotent: true, correctionId: correction.correctionId, message: `更正单 ${correction.correctionId} 已驳回。` }
  }

  if (cmd.decision === 'reject') {
    correction.status = '已驳回'
    correction.resolvedAt = at
    addEvent(state, {
      at,
      actor,
      kind: 'correction',
      action: '更正申请驳回',
      detail: `更正单 ${correction.correctionId} 被驳回，${correction.photoId} 维持 ${correction.fromOperator} 的凭证 ${correction.fromVoucherId}；${correction.toOperator} 需等待对方退还后再认领。`,
      photoId: correction.photoId,
      voucherId: correction.fromVoucherId,
    })
    state.revision += 1
    return { ok: true, correctionId: correction.correctionId, message: `更正单 ${correction.correctionId} 已驳回：P2 维持 ${correction.fromOperator} 的认领；${correction.toOperator} 可等待退还后办理。` }
  }

  const active = activeClaimOf(state, correction.photoId)
  const toVoucher = voucherById(state, correction.toVoucherId)
  if (!active || !toVoucher) {
    return fail('CORRECTION_BROKEN', '更正单关联的当前有效认领或目标凭证缺失，无法转移。')
  }
  correction.status = '证据成立·已转移'
  correction.resolvedAt = at
  transferOwnership(state, {
    photoId: correction.photoId,
    correctionId: correction.correctionId,
    fromClaim: active,
    toVoucher,
    at,
    reason: `负责人裁定更正成立（依据拍摄记录 ${correction.recordId}）`,
  })
  state.revision += 1
  return { ok: true, correctionId: correction.correctionId, transferred: true, message: `更正单 ${correction.correctionId} 裁定成立：${correction.photoId} 已转移给 ${correction.toOperator} 的凭证 ${correction.toVoucherId}。` }
}

/* ------------------------------------------------------------------ */
/* 动作：原认领人退还候选（另一条解决路径）                              */
/* ------------------------------------------------------------------ */

export interface ReleaseCommand {
  photoId?: string
  claimId?: string
  operator: string
  at?: string
}

export function releaseClaim(state: ClaimState, cmd: ReleaseCommand): CommandResult {
  const at = stampOf(cmd.at)
  const operator = cmd.operator?.trim() || state.currentOperator
  let claim: ClaimRecord | undefined
  if (cmd.claimId) claim = state.claims.find((c) => c.claimId === cmd.claimId && c.status === '有效')
  if (!claim && cmd.photoId) claim = activeClaimOf(state, cmd.photoId) ?? undefined
  if (!claim) return fail('NO_ACTIVE_CLAIM', '该照片当前没有有效认领，无需退还。')

  if (claim.operator !== operator && operator !== '负责人') {
    return fail('NOT_OWNER', `只有当前认领人 ${claim.operator}（或负责人）可以退还 ${claim.photoId} 的认领。`)
  }

  const sealedVoucher = voucherById(state, claim.voucherId)
  if (sealedVoucher?.sealStatus === '已签封') {
    return fail(
      'VOUCHER_SEALED',
      `凭证 ${sealedVoucher.voucherId}（${sealedVoucher.bagCode}）已签封（封签号 ${sealedVoucher.sealNo ?? '—'}），不能退还其照片凭据；错属更正请在封袋确认前办理。`,
    )
  }

  claim.status = '已退还'
  claim.note = `${operator} 主动退还，候选重新开放。`
  const voucher = voucherById(state, claim.voucherId)
  if (voucher && voucher.activeClaimId === claim.claimId) {
    voucher.activeClaimId = null
    if (voucher.sealStatus !== '已签封') voucher.supplementStatus = '待补证'
  }
  addWriteBack(state, {
    at,
    voucherId: claim.voucherId,
    photoId: claim.photoId,
    bagNo: claim.bagNo,
    kind: '退还回写',
    summary: `${claim.operator} 退还 ${claim.photoId}（认领 ${claim.claimId}），封袋补证清单 ${claim.voucherId} 清空当前照片；不自动改派下一张，原袋可继续手动补证。`,
  })
  addEvent(state, {
    at,
    actor: operator,
    kind: 'release',
    action: '退还认领',
    detail: `${operator} 退还 ${claim.photoId} 的有效认领 ${claim.claimId}（凭证 ${claim.voucherId}）；候选回到未认领池，其他经办可重新认领。`,
    photoId: claim.photoId,
    voucherId: claim.voucherId,
  })
  state.revision += 1
  return {
    ok: true,
    claimId: claim.claimId,
    message: `${claim.photoId} 已由 ${claim.operator} 退还，候选重新开放；系统不会自动换到下一条照片，原袋 ${voucher?.bagCode ?? claim.voucherId} 仍可继续补证。`,
  }
}

/* ------------------------------------------------------------------ */
/* 动作：负责人凭当前有效凭据确认签封                                    */
/* ------------------------------------------------------------------ */

export interface SealCommand {
  voucherId: string
  operator?: string
  at?: string
}

export function confirmSeal(state: ClaimState, cmd: SealCommand): CommandResult {
  const voucher = voucherById(state, cmd.voucherId)
  if (!voucher) return fail('VOUCHER_NOT_FOUND', `没有找到成袋凭证 ${cmd.voucherId}`)
  const at = stampOf(cmd.at)
  const confirmer = cmd.operator?.trim() || state.currentOperator || '负责人'

  if (voucher.sealStatus === '已签封') {
    return {
      ok: true,
      idempotent: true,
      sealNo: voucher.sealNo ?? undefined,
      message: `凭证 ${voucher.voucherId}（${voucher.bagCode}）已于 ${voucher.sealConfirmedAt} 由 ${voucher.sealConfirmer} 签封（封签号 ${voucher.sealNo}），无需重复确认。`,
    }
  }

  const claim = voucher.activeClaimId
    ? state.claims.find((c) => c.claimId === voucher.activeClaimId && c.status === '有效')
    : null
  const photo = claim ? photoById(state, claim.photoId) : null
  if (!claim || !photo) {
    return fail(
      'NO_VALID_CREDENTIAL',
      `凭证 ${voucher.voucherId}（${voucher.bagCode}）当前没有「有效」照片凭据（候选可能已被更正转出或退还），不能确认签封；请先从封袋补证清单重新选择照片补证。`,
    )
  }

  const sealNo = `SF-${photo.photoId}-${compactDay(at)}-${String(state.seq + 1).padStart(3, '0')}`
  voucher.sealStatus = '已签封'
  voucher.supplementStatus = '已签封'
  voucher.sealNo = sealNo
  voucher.sealConfirmedAt = at
  voucher.sealConfirmer = confirmer

  addWriteBack(state, {
    at,
    voucherId: voucher.voucherId,
    photoId: photo.photoId,
    bagNo: voucher.bagNo,
    kind: '签封确认',
    summary: `负责人 ${confirmer} 凭当前有效凭据 ${claim.claimId}（照片 ${photo.photoId}）确认签封，封签号 ${sealNo}。`,
  })
  addEvent(state, {
    at,
    actor: confirmer,
    kind: 'seal',
    action: '确认签封',
    detail: `负责人返回后凭当前有效凭据 ${claim.claimId}（${photo.photoId}，${photo.bagNo}·${photo.period}）对 ${voucher.bagCode}（${voucher.voucherId}，经办 ${voucher.handler}）确认签封，封签号 ${sealNo}。`,
    photoId: photo.photoId,
    voucherId: voucher.voucherId,
  })
  state.revision += 1
  return {
    ok: true,
    sealNo,
    message: `签封完成：${voucher.bagCode}（袋号 ${voucher.bagNo}，经办 ${voucher.handler}）已凭当前有效照片 ${photo.photoId} 确认签封，封签号 ${sealNo}；照片记录现在可反查对应袋与签封事实。`,
  }
}

export function setCurrentOperator(state: ClaimState, operator: string): CommandResult {
  if (!OPERATORS.includes(operator as Operator) && operator !== '丙') {
    return fail('BAD_OPERATOR', `未知经办身份：${operator}`)
  }
  state.currentOperator = operator
  state.revision += 1
  return { ok: true, message: `当前经办切换为「${operator}」` }
}
