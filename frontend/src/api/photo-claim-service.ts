/**
 * 照片认领候选的本地数据服务：
 * - 独立 localStorage 键持久化场景状态（首次打开播种 B11/P1/P2/甲/乙 场景）；
 * - 每个动作都在一次同步 read-modify-write 内完成，JS 单线程 + localStorage
 *   同步写保证同一候选的并发认领只有一次合法生效；
 * - 跨标签页通过 storage 事件通知；
 * - 在 window.photoClaimApi 暴露同一套能力，便于页面外的场景脚本/验收调用。
 */

import {
  adjudicateCorrection,
  buildSeedState,
  claimPhoto,
  claimStats,
  candidateViews,
  confirmSeal,
  handlerStatuses,
  openCandidate,
  queryAfternoonB11,
  releaseClaim,
  reverseLookup,
  setCurrentOperator,
  submitShootingRecord,
  voucherViews,
} from '@/domain/photo-claim'
import type {
  AdjudicateCommand,
  CandidateFilter,
  ClaimState,
  CommandResult,
  ClaimCommand,
  EvidenceCommand,
  ReleaseCommand,
  SealCommand,
} from '@/domain/photo-claim'

export const CLAIM_STORAGE_KEY = 'field-sampler:photo-claim:v1'

type Listener = (state: ClaimState) => void
const listeners = new Set<Listener>()

/** Node / 无 localStorage 环境下的内存兜底。 */
const memoryStorage = new Map<string, string>()

function storageArea(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  } catch {
    /* ignore */
  }
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as { localStorage?: Storage }).localStorage) {
      return (globalThis as { localStorage: Storage }).localStorage
    }
  } catch {
    /* ignore */
  }
  return null
}

function readRaw(): string | null {
  const area = storageArea()
  if (area) {
    try {
      return area.getItem(CLAIM_STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }
  return memoryStorage.get(CLAIM_STORAGE_KEY) ?? null
}

function writeRaw(raw: string): void {
  const area = storageArea()
  if (area) {
    try {
      area.setItem(CLAIM_STORAGE_KEY, raw)
      return
    } catch {
      /* fall through to memory */
    }
  }
  memoryStorage.set(CLAIM_STORAGE_KEY, raw)
}

export function readClaimState(): ClaimState {
  const raw = readRaw()
  if (!raw) {
    const seed = buildSeedState()
    writeRaw(JSON.stringify(seed))
    return seed
  }
  try {
    const parsed = JSON.parse(raw) as ClaimState
    if (parsed && parsed.schema === 1 && Array.isArray(parsed.photos) && Array.isArray(parsed.vouchers)) {
      return parsed
    }
  } catch {
    /* corrupted → reseed */
  }
  const seed = buildSeedState()
  writeRaw(JSON.stringify(seed))
  return seed
}

function persist(state: ClaimState): void {
  writeRaw(JSON.stringify(state))
  for (const listener of listeners) {
    try {
      listener(state)
    } catch {
      /* listener errors must not break the action */
    }
  }
}

/**
 * 原子执行一个领域动作：读取最新落盘状态 → 领域函数同步改账 → 落盘 → 通知。
 * 返回动作结果与最新状态快照。
 */
export function executeClaimAction(
  mutate: (state: ClaimState) => CommandResult,
): { result: CommandResult; state: ClaimState } {
  const state = readClaimState()
  const result = mutate(state)
  persist(state)
  return { result, state: JSON.parse(JSON.stringify(state)) as ClaimState }
}

export function getClaimState(): ClaimState {
  return JSON.parse(JSON.stringify(readClaimState())) as ClaimState
}

export function resetPhotoClaimScenario(): ClaimState {
  const seed = buildSeedState()
  persist(seed)
  return JSON.parse(JSON.stringify(seed)) as ClaimState
}

export function subscribeClaim(listener: Listener): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === CLAIM_STORAGE_KEY) listener(getClaimState())
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }
  return () => {
    listeners.delete(listener)
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage)
    }
  }
}

/* ---------------- 视图查询（不落盘） ---------------- */

export function listClaimCandidates(filter: CandidateFilter = {}) {
  return candidateViews(readClaimState(), filter)
}

export function getAfternoonB11Candidates() {
  return queryAfternoonB11(readClaimState())
}

export function listClaimVouchers() {
  return voucherViews(readClaimState())
}

export function listHandlerStatuses() {
  return handlerStatuses(readClaimState())
}

export function getPhotoReverseLookup(photoId: string) {
  return reverseLookup(readClaimState(), photoId)
}

export function getClaimStats() {
  return claimStats(readClaimState())
}

/* ---------------- 动作 ---------------- */

export function recordCandidateOpen(photoId: string, operator?: string) {
  return executeClaimAction((state) => openCandidate(state, { photoId, operator }))
}

export function claimCandidate(cmd: ClaimCommand) {
  return executeClaimAction((state) => claimPhoto(state, cmd))
}

export function submitPhotoEvidence(cmd: EvidenceCommand) {
  return executeClaimAction((state) => submitShootingRecord(state, cmd))
}

export function adjudicatePhotoCorrection(cmd: AdjudicateCommand) {
  return executeClaimAction((state) => adjudicateCorrection(state, cmd))
}

export function releasePhotoClaim(cmd: ReleaseCommand) {
  return executeClaimAction((state) => releaseClaim(state, cmd))
}

export function confirmBagSeal(cmd: SealCommand) {
  return executeClaimAction((state) => confirmSeal(state, cmd))
}

export function switchClaimOperator(operator: string) {
  return executeClaimAction((state) => setCurrentOperator(state, operator))
}

/* ---------------- 页面外 / 验收脚本 API ---------------- */

const claimApi = {
  storageKey: CLAIM_STORAGE_KEY,
  state: getClaimState,
  reset: resetPhotoClaimScenario,
  query: listClaimCandidates,
  queryB11Afternoon: getAfternoonB11Candidates,
  vouchers: listClaimVouchers,
  handlerStatuses: listHandlerStatuses,
  reverseLookup: getPhotoReverseLookup,
  stats: getClaimStats,
  open: recordCandidateOpen,
  claim: claimCandidate,
  submitEvidence: submitPhotoEvidence,
  adjudicate: adjudicatePhotoCorrection,
  release: releasePhotoClaim,
  confirmSeal: confirmBagSeal,
  setOperator: switchClaimOperator,
}

export type PhotoClaimApi = typeof claimApi

if (typeof globalThis !== 'undefined') {
  const target = globalThis as unknown as { photoClaimApi?: PhotoClaimApi }
  target.photoClaimApi = claimApi
}

export default claimApi
