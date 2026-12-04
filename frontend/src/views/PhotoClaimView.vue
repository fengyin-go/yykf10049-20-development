<template>
  <section class="claim-page" data-testid="photo-claim-page" data-module="photo-claim">
    <header class="page-head claim-head">
      <div>
        <h2>照片认领候选 · 封袋补证</h2>
        <p class="page-desc">
          现场拍照照片按<strong>拍摄时段</strong>与<strong>袋号</strong>检索未认领封签候选；同一照片只能被一份成袋凭证认领，
          认领结果回写封袋补证清单；负责人返回后凭当前有效凭据确认签封。
        </p>
      </div>
      <div class="page-actions">
        <label class="operator-switch">
          <span>当前经办身份</span>
          <select
            v-model="operatorChoice"
            data-testid="operator-switch"
            @change="onOperatorChange"
          >
            <option value="甲">甲（袋员 · BAG-1101）</option>
            <option value="乙">乙（袋员 · BAG-1102）</option>
            <option value="负责人">负责人（签封确认）</option>
          </select>
        </label>
        <button class="btn ghost" data-testid="reset-claim-scenario" type="button" @click="resetScenario">
          重置场景
        </button>
      </div>
    </header>

    <div class="claim-guide" data-testid="scenario-guide">
      <p>
        场景：袋号 <strong>B11</strong> 上午有 <strong>P1</strong>、下午有 <strong>P2</strong> 两张照片；
        <strong>P2 先被甲点开并申请认领</strong>（凭证 BAG-1101）。乙持有实际拍摄记录，证明 P2 对应自己手里的 BAG-1102，
        与甲的归属冲突；两人均未完成封袋确认。
      </p>
      <p class="guide-rule">
        规则：同一张照片只允许一份有效成袋凭证；拍摄记录证明错属后更正转移，两位经办均可追查；
        候选失效<strong>不会自动跳到下一张</strong>，原袋仍可手动选片补证。
      </p>
    </div>

    <nav class="claim-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        :class="['claim-tab', { active: tab === 'candidates' }]"
        data-testid="tab-candidates"
        @click="tab = 'candidates'"
      >
        照片认领候选
        <span class="tab-count">{{ stats.used }}/{{ stats.photos }} 已使用</span>
      </button>
      <button
        type="button"
        role="tab"
        :class="['claim-tab', { active: tab === 'supplements' }]"
        data-testid="tab-supplements"
        @click="tab = 'supplements'"
      >
        封袋补证清单
        <span class="tab-count">{{ stats.pendingVouchers }} 待签封</span>
      </button>
      <button
        type="button"
        role="tab"
        :class="['claim-tab', { active: tab === 'trace' }]"
        data-testid="tab-trace"
        @click="tab = 'trace'"
      >
        照片反查 · 更正追查
        <span v-if="stats.corrections" class="tab-count alert">{{ stats.corrections }} 张更正单</span>
      </button>
    </nav>

    <!-- ============ 页签一：照片认领候选 ============ -->
    <div v-show="tab === 'candidates'" class="tab-panel">
      <form class="filter-bar claim-filter" data-testid="candidate-filter-form" @submit.prevent="applyQuery">
        <label class="filter-item">
          <span>袋号</span>
          <input
            v-model="form.bagNo"
            data-testid="claim-filter-bag"
            placeholder="输入袋号，如 B11"
            @keyup.enter="applyQuery"
          />
        </label>
        <label class="filter-item">
          <span>拍摄时段</span>
          <select v-model="form.period" data-testid="claim-filter-period">
            <option value="">全部时段</option>
            <option value="上午">上午</option>
            <option value="下午">下午</option>
          </select>
        </label>
        <label class="filter-item">
          <span>认领状态</span>
          <select v-model="form.status" data-testid="claim-filter-status">
            <option value="">全部状态</option>
            <option value="未认领">未认领</option>
            <option value="已认领">已认领（已被使用）</option>
            <option value="争议中">争议中</option>
            <option value="已更正转移">已更正转移</option>
            <option value="已退还">已退还</option>
          </select>
        </label>
        <label class="filter-item grow">
          <span>关键词</span>
          <input v-model="form.keyword" data-testid="claim-filter-keyword" placeholder="照片编号 / 拍摄对象" />
        </label>
        <div class="filter-actions">
          <button class="btn primary" data-testid="claim-query" type="submit">查询候选</button>
          <button class="btn ghost" data-testid="claim-filter-reset" type="button" @click="resetFilters">重置条件</button>
        </div>
      </form>

      <p class="result-summary" data-testid="claim-result-summary">
        筛选条件：袋号「{{ applied.bagNo || '全部' }}」· 时段「{{ applied.period || '全部' }}」· 状态「{{ applied.status || '全部' }}」；
        共命中 <strong>{{ candidates.length }}</strong> 条候选（查询结果区分拍摄时段与认领状态）。
      </p>

      <div class="table-scroll">
        <table class="data-table claim-table">
          <thead>
            <tr>
              <th>照片编号</th>
              <th>袋号</th>
              <th>拍摄时段</th>
              <th>拍摄时间</th>
              <th>拍摄对象</th>
              <th>认领状态</th>
              <th>当前归属来源（可追查）</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="c in candidates"
              :key="c.photoId"
              :data-testid="`candidate-row-${c.photoId}`"
              :data-photo-id="c.photoId"
              :data-bag-no="c.bagNo"
              :data-period="c.period"
              :data-claim-status="c.claimStatus"
              :data-used="String(c.used)"
            >
              <td><strong class="photo-id">{{ c.photoId }}</strong></td>
              <td><span class="bag-no">{{ c.bagNo }}</span></td>
              <td>
                <span class="period-tag" :data-period="c.period" data-testid="period-tag">
                  {{ c.period }}
                </span>
              </td>
              <td class="nowrap">{{ c.shotAt }}</td>
              <td>{{ c.title }}</td>
              <td>
                <span
                  class="status-badge"
                  :class="badgeClass(c)"
                  :data-testid="`candidate-status-${c.photoId}`"
                  :data-status="c.claimStatus"
                >
                  {{ c.statusLabel }}
                </span>
              </td>
              <td>
                <template v-if="c.activeClaim">
                  <button
                    class="link owner-link"
                    type="button"
                    :data-testid="`owner-trace-${c.photoId}`"
                    @click="openTrace(c.photoId)"
                  >
                    {{ c.ownerOperator }} · {{ c.ownerBagCode }}
                  </button>
                    <div class="trace-sub">
                      凭证 {{ c.ownerVoucherId }} · 认领 {{ c.activeClaim.claimId }} · {{ c.activeClaim.source }}
                    </div>
                </template>
                <span v-else class="muted">暂无归属，可认领补证</span>
              </td>
              <td class="row-actions claim-row-actions">
                <button
                  class="btn primary small"
                  type="button"
                  :data-testid="`claim-${c.photoId}`"
                  @click="claimFromCandidate(c)"
                >
                  认领补证
                </button>
                <button class="link" type="button" :data-testid="`trace-${c.photoId}`" @click="openTrace(c.photoId)">
                  追查/反查
                </button>
                <button
                  class="link evidence-link"
                  type="button"
                  :data-testid="`evidence-${c.photoId}`"
                  @click="openEvidence(c)"
                >
                  提交拍摄记录
                </button>
              </td>
            </tr>
            <tr v-if="!candidates.length">
              <td colspan="8" class="empty-state">
                没有符合筛选条件的照片候选。注意：失效候选不会自动切换到下一条照片，请调整条件或回到封袋补证清单手动选片。
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ============ 页签二：封袋补证清单 ============ -->
    <div v-show="tab === 'supplements'" class="tab-panel">
      <p class="result-summary">
        照片认领候选的结果会<strong>回写</strong>本清单；每行是一份成袋凭证（原单）。负责人返回后，只能凭该行
        <strong>当前有效</strong>的照片凭据执行「确认签封」。
      </p>
      <div class="table-scroll">
        <table class="data-table claim-table">
          <thead>
            <tr>
              <th>成袋凭证</th>
              <th>封袋编号</th>
              <th>袋号</th>
              <th>经办</th>
              <th>封袋状态</th>
              <th>补证状态</th>
              <th>当前有效照片凭据</th>
              <th>争议 / 更正说明</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="v in vouchers"
              :key="v.voucherId"
              :data-testid="`voucher-row-${v.voucherId}`"
              :data-voucher-id="v.voucherId"
              :data-handler="v.handler"
              :data-seal-status="v.sealStatus"
            >
              <td class="nowrap"><strong>{{ v.voucherId }}</strong></td>
              <td class="nowrap">{{ v.bagCode }}</td>
              <td><span class="bag-no">{{ v.bagNo }}</span></td>
              <td>{{ v.handler }}</td>
              <td>
                <span class="seal-badge" :class="v.sealStatus === '已签封' ? 'sealed' : 'unsealed'" data-testid="voucher-seal-state">
                  {{ v.sealStatus }}<template v-if="v.sealNo">（{{ v.sealNo }}）</template>
                </span>
              </td>
              <td>{{ v.supplementStatus }}</td>
              <td>
                <template v-if="v.activePhoto && v.activeClaim">
                  <button class="link" type="button" :data-testid="`voucher-photo-${v.voucherId}`" @click="openTrace(v.activePhoto!.photoId)">
                    {{ v.activePhoto.photoId }}（{{ v.activePhoto.period }}）
                  </button>
                  <div class="trace-sub">{{ v.activeClaim.claimId }} · {{ v.activeClaim.source }}</div>
                </template>
                <span v-else class="muted">无有效凭据（需重新选片）</span>
              </td>
              <td class="dispute-cell">{{ v.disputeHeadline }}</td>
              <td class="row-actions claim-row-actions">
                <button
                  class="btn primary small"
                  type="button"
                  :data-testid="`pick-${v.voucherId}`"
                  :disabled="v.sealStatus === '已签封'"
                  :title="v.sealStatus === '已签封' ? '凭证已签封，照片凭据锁定' : '选择一张照片补证'"
                  @click="openPicker(v)"
                >
                  选择照片补证
                </button>
                <button
                  class="btn small"
                  type="button"
                  :data-testid="`seal-${v.voucherId}`"
                  :disabled="!v.canConfirmSeal"
                  :title="v.canConfirmSeal ? '凭当前有效凭据确认签封' : '当前没有有效照片凭据，不能签封'"
                  @click="confirmSeal(v)"
                >
                  确认签封
                </button>
                <button
                  v-if="v.activeClaim && v.sealStatus !== '已签封' && (operatorChoice === v.handler || operatorChoice === '负责人')"
                  class="link release-link"
                  type="button"
                  :data-testid="`release-${v.voucherId}`"
                  @click="releaseVoucher(v)"
                >
                  退还认领
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 class="section-title" data-testid="writeback-title">回写记录（认领 / 更正 / 退还 / 签封）</h3>
      <div class="table-scroll">
        <table class="data-table claim-table" data-testid="writeback-table">
          <thead>
            <tr><th>回写编号</th><th>时间</th><th>类型</th><th>成袋凭证</th><th>照片</th><th>袋号</th><th>回写摘要</th></tr>
          </thead>
          <tbody>
            <tr v-for="w in writeBacksDesc" :key="w.writeBackId" :data-testid="`writeback-${w.writeBackId}`">
              <td class="nowrap">{{ w.writeBackId }}</td>
              <td class="nowrap">{{ w.at }}</td>
              <td><span class="wb-kind" :data-kind="w.kind">{{ w.kind }}</span></td>
              <td class="nowrap">{{ w.voucherId }}</td>
              <td><strong>{{ w.photoId }}</strong></td>
              <td>{{ w.bagNo }}</td>
              <td class="dispute-cell">{{ w.summary }}</td>
            </tr>
            <tr v-if="!writeBacksDesc.length">
              <td colspan="7" class="empty-state">暂无回写记录。</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ============ 页签三：反查与更正追查 ============ -->
    <div v-show="tab === 'trace'" class="tab-panel">
      <h3 class="section-title">两位经办回原单后的处理状态（更正与原单能力可查）</h3>
      <div class="handler-grid">
        <article
          v-for="h in handlerCards"
          :key="h.operator"
          class="handler-card"
          :class="`p2-${h.p2State}`"
          :data-testid="`handler-card-${h.operator}`"
          :data-p2-state="h.p2State"
        >
          <header>
            <strong>经办 {{ h.operator }}</strong>
            <span class="handler-voucher">{{ h.voucher.voucherId }} · {{ h.voucher.bagCode }} · 袋号 {{ h.voucher.bagNo }}</span>
          </header>
          <p class="handler-headline" :data-testid="`handler-headline-${h.operator}`">{{ h.headline }}</p>
          <p class="handler-next"><span>下一步：</span>{{ h.nextAction }}</p>
          <p class="handler-capability" :data-testid="`handler-capability-${h.operator}`">
            原单处理：
            <strong :class="h.canProcessOriginal ? 'cap-yes' : 'cap-no'">
              {{ h.canProcessOriginal ? '仍可处理（可继续选片补证 / 签封）' : '原单已完成签封' }}
            </strong>
          </p>
        </article>
      </div>

      <div class="trace-grid">
        <section class="trace-card" data-testid="reverse-lookup-card">
          <h3 class="section-title">照片记录反查对应袋与签封事实</h3>
          <label class="trace-select-row">
            <span>选择照片</span>
            <select v-model="tracePhotoId" data-testid="trace-photo-select" @change="onTracePhotoChange">
              <option v-for="p in state.photos" :key="p.photoId" :value="p.photoId">
                {{ p.photoId }}（{{ p.bagNo }} · {{ p.period }}）
              </option>
            </select>
          </label>

          <div v-if="trace" :data-testid="`trace-panel-${trace.photo.photoId}`" class="reverse-panel">
            <dl class="fact-list">
              <dt>照片编号</dt><dd data-testid="reverse-photo-id">{{ trace.photo.photoId }}</dd>
              <dt>袋号</dt><dd data-testid="reverse-bag-no">{{ trace.photo.bagNo }}</dd>
              <dt>拍摄时段</dt><dd>{{ trace.photo.period }}</dd>
              <dt>拍摄时间</dt><dd>{{ trace.photo.shotAt }}</dd>
              <dt>拍摄对象</dt><dd>{{ trace.photo.title }}</dd>
              <dt>拍摄人</dt><dd>{{ trace.photo.shooter ?? '—' }}</dd>
              <dt>认领状态</dt><dd>
                <span class="status-badge" :class="badgeClass(trace.candidate)" :data-testid="`reverse-status-${trace.photo.photoId}`">
                  {{ trace.candidate.statusLabel }}
                </span>
              </dd>
            </dl>

            <h4>对应的袋（成袋凭证）</h4>
            <dl class="fact-list" data-testid="reverse-bag-facts">
              <template v-if="trace.current">
                <dt>有效认领</dt><dd data-testid="reverse-claim-id">{{ trace.current.claimId }}（{{ trace.current.source }} · {{ trace.current.at }}）</dd>
                <dt>成袋凭证</dt><dd data-testid="reverse-voucher-id">{{ trace.current.voucherId }}</dd>
                <dt>封袋编号</dt><dd data-testid="reverse-bag-code">{{ trace.current.bagCode }}</dd>
                <dt>袋号</dt><dd data-testid="reverse-bag-no-current">{{ trace.current.bagNo }}</dd>
                <dt>经办</dt><dd data-testid="reverse-handler">{{ trace.current.handler }}</dd>
              </template>
              <template v-else>
                <dt>当前归属</dt><dd class="muted" data-testid="reverse-no-owner">无有效认领（候选未被使用）</dd>
              </template>
            </dl>

            <h4>签封事实</h4>
            <dl class="fact-list" data-testid="reverse-seal-facts">
              <dt>封袋/签封状态</dt>
              <dd data-testid="reverse-seal-state">{{ trace.seal?.sealStatus ?? '无对应凭证' }}</dd>
              <template v-if="trace.seal?.sealNo">
                <dt>封签编号</dt><dd data-testid="reverse-seal-no">{{ trace.seal.sealNo }}</dd>
                <dt>签封时间</dt><dd data-testid="reverse-seal-at">{{ trace.seal.confirmedAt }}</dd>
                <dt>确认人</dt><dd data-testid="reverse-seal-confirmer">{{ trace.seal.confirmer }}</dd>
              </template>
              <template v-else>
                <dt>签封</dt><dd class="muted">尚未完成封袋确认；需先有当前有效照片凭据，再由负责人确认签封。</dd>
              </template>
            </dl>

            <div class="trace-actions">
              <button
                v-if="trace.candidate.activeClaim && trace.seal?.sealStatus !== '已签封' && (operatorChoice === trace.current?.handler || operatorChoice === '负责人')"
                class="btn small"
                type="button"
                :data-testid="`trace-release-${trace.photo.photoId}`"
                @click="releasePhoto(trace.photo.photoId)"
              >
                退还该照片认领
              </button>
              <button class="btn primary small" type="button" :data-testid="`trace-evidence-${trace.photo.photoId}`" @click="openEvidence(trace.candidate)">
                提交/查看拍摄记录
              </button>
            </div>
          </div>
        </section>

        <section class="trace-card">
          <h3 class="section-title">更正记录（两位经办都可查）</h3>
          <div v-if="corrections.length" class="correction-list">
            <article
              v-for="c in corrections"
              :key="c.correctionId"
              class="correction-item"
              :class="`corr-${c.status}`"
              :data-testid="`correction-row-${c.correctionId}`"
            >
              <header>
                <strong>{{ c.correctionId }}</strong>
                <span class="corr-status" :data-status="c.status">{{ c.status }}</span>
              </header>
              <p>照片 <strong>{{ c.photoId }}</strong> 的归属：{{ c.fromOperator }}（{{ c.fromVoucherId }}）
                → {{ c.toOperator }}（{{ c.toVoucherId }}）</p>
              <p class="corr-reason">{{ c.reason }}</p>
              <p class="corr-time">建单 {{ c.at }}<template v-if="c.resolvedAt"> · 处理 {{ c.resolvedAt }}</template></p>
              <div v-if="c.status === '待裁定'" class="corr-actions">
                <button class="btn primary small" type="button" :data-testid="`uphold-${c.correctionId}`" @click="adjudicate(c.correctionId, 'uphold')">
                  裁定证据成立并转移
                </button>
                <button class="btn small" type="button" :data-testid="`reject-${c.correctionId}`" @click="adjudicate(c.correctionId, 'reject')">
                  驳回更正
                </button>
              </div>
            </article>
          </div>
          <p v-else class="muted" data-testid="no-corrections">
            暂无更正单。乙在 P2 上提交实际拍摄记录、且核验通过后，这里会出现错属更正记录，甲、乙均可查询。
          </p>

          <h3 class="section-title timeline-title">候选事件时间线（{{ tracePhotoId }}）</h3>
          <ol class="event-timeline" data-testid="event-timeline">
            <li v-for="e in trace?.events ?? []" :key="e.eventId" :data-testid="`event-${e.eventId}`" :data-kind="e.kind">
              <span class="event-at">{{ e.at }}</span>
              <span class="event-actor">{{ e.actor }}</span>
              <span class="event-action">{{ e.action }}</span>
              <span class="event-detail">{{ e.detail }}</span>
            </li>
            <li v-if="!trace?.events?.length" class="muted">暂无事件。</li>
          </ol>
        </section>
      </div>
    </div>

    <!-- ============ 弹窗：提交拍摄记录 ============ -->
    <div v-if="evidencePhoto" class="modal-backdrop" data-testid="evidence-modal" @click.self="closeEvidence">
      <form class="modal claim-modal" @submit.prevent="submitEvidence">
        <h3>提交实际拍摄记录 · {{ evidencePhoto.photoId }}</h3>
        <p class="modal-hint">
          记录将与候选照片的袋号、拍摄时段、拍摄时间自动核验；核验通过即认定错属并把照片更正转给记录持有人的成袋凭证。
        </p>
        <label class="create-field">
          <span>拍摄记录持有人（提交经办）</span>
          <select v-model="evidenceForm.operator" data-testid="evidence-operator">
            <option value="甲">甲（BAG-1101）</option>
            <option value="乙">乙（BAG-1102）</option>
          </select>
        </label>
        <label class="create-field">
          <span>拍摄记录编号</span>
          <input v-model="evidenceForm.recordId" data-testid="evidence-record-id" required />
        </label>
        <div class="modal-grid">
          <label class="create-field">
            <span>对应袋号</span>
            <input v-model="evidenceForm.bagNo" data-testid="evidence-bag" required />
          </label>
          <label class="create-field">
            <span>拍摄时段</span>
            <select v-model="evidenceForm.period" data-testid="evidence-period">
              <option value="上午">上午</option>
              <option value="下午">下午</option>
            </select>
          </label>
          <label class="create-field">
            <span>拍摄时间</span>
            <input v-model="evidenceForm.shotAt" data-testid="evidence-shot-at" placeholder="YYYY-MM-DD HH:mm" required />
          </label>
          <label class="create-field">
            <span>封签编号（凭据特征）</span>
            <input v-model="evidenceForm.evidenceSealNo" data-testid="evidence-seal-no" />
          </label>
        </div>
        <label class="create-field">
          <span>实际拍摄记录说明</span>
          <textarea v-model="evidenceForm.content" rows="4" data-testid="evidence-content" required></textarea>
        </label>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="closeEvidence">取消</button>
          <button class="btn primary" type="submit" data-testid="submit-evidence">提交拍摄记录并核验</button>
        </div>
      </form>
    </div>

    <!-- ============ 弹窗：从封袋清单选片 ============ -->
    <div v-if="pickerVoucher" class="modal-backdrop" data-testid="picker-modal" @click.self="closePicker">
      <div class="modal claim-modal picker-modal">
        <h3>为 {{ pickerVoucher.voucherId }}（{{ pickerVoucher.bagCode }} · 经办 {{ pickerVoucher.handler }}）选择补证照片</h3>
        <p class="modal-hint">
          可按袋号 / 时段缩小范围；点「选这张」后立即认领并回写本清单。已被其他凭证有效认领的照片不能重复选择。
        </p>
        <form class="filter-bar picker-filter" @submit.prevent>
          <label class="filter-item">
            <span>袋号</span>
            <input v-model="pickerForm.bagNo" data-testid="picker-bag" placeholder="如 B11" />
          </label>
          <label class="filter-item">
            <span>时段</span>
            <select v-model="pickerForm.period" data-testid="picker-period">
              <option value="">全部</option>
              <option value="上午">上午</option>
              <option value="下午">下午</option>
            </select>
          </label>
          <label class="filter-item">
            <span>状态</span>
            <select v-model="pickerForm.status" data-testid="picker-status">
              <option value="">全部</option>
              <option value="未认领">未认领</option>
              <option value="已认领">已认领</option>
              <option value="已退还">已退还</option>
              <option value="已更正转移">已更正转移</option>
            </select>
          </label>
        </form>
        <div class="table-scroll picker-table">
          <table class="data-table">
            <thead>
              <tr><th>照片</th><th>袋号</th><th>时段</th><th>时间</th><th>状态</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="c in pickerCandidates" :key="c.photoId" :data-testid="`picker-row-${c.photoId}`">
                <td><strong>{{ c.photoId }}</strong></td>
                <td>{{ c.bagNo }}</td>
                <td>{{ c.period }}</td>
                <td class="nowrap">{{ c.shotAt }}</td>
                <td>{{ c.statusLabel }}</td>
                <td>
                  <button
                    v-if="!c.used"
                    class="btn primary small"
                    type="button"
                    :data-testid="`picker-select-${c.photoId}`"
                    @click="pickPhoto(c)"
                  >
                    选这张
                  </button>
                  <button v-else class="btn small" type="button" disabled :data-testid="`picker-taken-${c.photoId}`">
                    已被{{ c.ownerOperator }}使用
                  </button>
                </td>
              </tr>
              <tr v-if="!pickerCandidates.length">
                <td colspan="6" class="empty-state">没有可选照片；失效候选不会自动顺延，请调整筛选。</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="page-actions modal-actions">
          <button class="btn" type="button" @click="closePicker">关闭</button>
        </div>
      </div>
    </div>

    <transition name="toast">
      <div
        v-if="toast"
        class="claim-toast"
        :class="toast.ok ? 'toast-ok' : 'toast-err'"
        data-testid="claim-message"
        :data-ok="String(toast.ok)"
        role="status"
      >
        {{ toast.text }}
      </div>
    </transition>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'

import {
  claimCandidate,
  confirmBagSeal,
  getClaimState,
  recordCandidateOpen,
  resetPhotoClaimScenario,
  releasePhotoClaim,
  submitPhotoEvidence,
  adjudicatePhotoCorrection,
  switchClaimOperator,
  subscribeClaim,
} from '@/api/photo-claim-service'
import {
  candidateViews,
  claimStats,
  handlerStatuses,
  reverseLookup,
  voucherViews,
} from '@/domain/photo-claim'
import type { CandidateView, ClaimState, VoucherView } from '@/domain/photo-claim'

const props = defineProps<{ initialTab?: string }>()
const route = useRoute()

type TabKey = 'candidates' | 'supplements' | 'trace'
const initialTab: TabKey =
  props.initialTab === 'supplements' || props.initialTab === 'trace' ? props.initialTab : 'candidates'
const tab = ref<TabKey>(initialTab)

const state = ref<ClaimState>(getClaimState())
const operatorChoice = ref<string>(state.value.currentOperator || '甲')

const form = reactive({ bagNo: '', period: '', status: '', keyword: '' })
const applied = ref<Record<string, string>>({})

const toast = ref<{ ok: boolean; text: string } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null

function showToast(ok: boolean, text: string) {
  toast.value = { ok, text }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = null
  }, 9000)
}

function refresh() {
  state.value = getClaimState()
  operatorChoice.value = state.value.currentOperator || operatorChoice.value
}

const candidates = computed<CandidateView[]>(() =>
  candidateViews(state.value, {
    bagNo: applied.value.bagNo || undefined,
    period: applied.value.period || undefined,
    status: applied.value.status || undefined,
    keyword: applied.value.keyword || undefined,
  }),
)

const vouchers = computed<VoucherView[]>(() => voucherViews(state.value))
const handlerCards = computed(() => handlerStatuses(state.value))
const stats = computed(() => claimStats(state.value))
const corrections = computed(() => [...state.value.corrections].reverse())
const writeBacksDesc = computed(() => [...state.value.writeBacks].reverse())

const tracePhotoId = ref<string>(String(route.query.photo ?? 'P2'))
const trace = computed(() => reverseLookup(state.value, tracePhotoId.value))

/* ---------------- 筛选 ---------------- */

function applyQuery() {
  applied.value = { ...form }
}

function resetFilters() {
  form.bagNo = ''
  form.period = ''
  form.status = ''
  form.keyword = ''
  applied.value = {}
}

/* ---------------- 身份 / 重置 ---------------- */

function onOperatorChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  const { result } = switchClaimOperator(value)
  refresh()
  showToast(result.ok, result.message)
}

function resetScenario() {
  state.value = resetPhotoClaimScenario()
  operatorChoice.value = state.value.currentOperator
  resetFilters()
  tracePhotoId.value = 'P2'
  showToast(true, '场景已重置为初始状态：B11 上午 P1 未认领、下午 P2 已由甲（BAG-1101）认领，乙待提交拍摄记录。')
}

/* ---------------- 候选动作 ---------------- */

function badgeClass(c: CandidateView): string {
  switch (c.claimStatus) {
    case '已认领':
      return 'badge-used'
    case '已更正转移':
      return 'badge-transferred'
    case '争议中':
      return 'badge-dispute'
    case '已退还':
      return 'badge-released'
    default:
      return 'badge-free'
  }
}

function claimFromCandidate(c: CandidateView) {
  const { result } = claimCandidate({ photoId: c.photoId, operator: operatorChoice.value })
  refresh()
  showToast(result.ok, result.message)
}

function openTrace(photoId: string) {
  tracePhotoId.value = photoId
  tab.value = 'trace'
  recordCandidateOpen(photoId, operatorChoice.value)
  refresh()
}

function onTracePhotoChange() {
  recordCandidateOpen(tracePhotoId.value, operatorChoice.value)
  refresh()
}

function releasePhoto(photoId: string) {
  const { result } = releasePhotoClaim({ photoId, operator: operatorChoice.value })
  refresh()
  showToast(result.ok, result.message)
}

/* ---------------- 清单动作 ---------------- */

function confirmSeal(v: VoucherView) {
  const { result } = confirmBagSeal({ voucherId: v.voucherId, operator: operatorChoice.value })
  refresh()
  showToast(result.ok, result.message)
}

function releaseVoucher(v: VoucherView) {
  if (!v.activePhoto) {
    showToast(false, `凭证 ${v.voucherId} 当前没有有效照片凭据，无可退还的认领。`)
    return
  }
  const { result } = releasePhotoClaim({ photoId: v.activePhoto.photoId, operator: operatorChoice.value })
  refresh()
  showToast(result.ok, result.message)
}

function adjudicate(correctionId: string, decision: 'uphold' | 'reject') {
  const { result } = adjudicatePhotoCorrection({ correctionId, decision, operator: operatorChoice.value })
  refresh()
  showToast(result.ok, result.message)
}

/* ---------------- 拍摄记录弹窗 ---------------- */

const evidencePhoto = ref<CandidateView | null>(null)
const evidenceForm = reactive({
  operator: '乙',
  recordId: '',
  bagNo: '',
  period: '下午' as string,
  shotAt: '',
  evidenceSealNo: '',
  content: '',
})

function openEvidence(c: CandidateView) {
  evidencePhoto.value = c
  if (c.photoId === 'P2') {
    evidenceForm.operator = '乙'
    evidenceForm.recordId = 'SHOT-REC-YI-P2'
    evidenceForm.bagNo = 'B11'
    evidenceForm.period = '下午'
    evidenceForm.shotAt = '2026-12-04 15:42'
    evidenceForm.evidenceSealNo = 'SF-Y-02'
    evidenceForm.content =
      '实际拍摄记录（拍摄人：乙）：2026-12-04 15:42（下午时段）在 B11 袋封签处拍摄 P2，画面含 B11 袋号与下午封签（封签号 SF-Y-02）；设备拍摄记录与乙手里 BAG-1102 袋的封袋时间一致，P2 对应乙经手的袋，并非甲的 BAG-1101。'
  } else {
    evidenceForm.operator = operatorChoice.value === '甲' || operatorChoice.value === '乙' ? operatorChoice.value : '甲'
    evidenceForm.recordId = `SHOT-REC-${c.photoId}-${evidenceForm.operator}`
    evidenceForm.bagNo = c.bagNo
    evidenceForm.period = c.period
    evidenceForm.shotAt = c.shotAt
    evidenceForm.evidenceSealNo = ''
    evidenceForm.content = `实际拍摄记录（拍摄人：${c.shooter ?? evidenceForm.operator}）：${c.shotAt}（${c.period}）拍摄 ${c.photoId}，袋号 ${c.bagNo}，拍摄对象：${c.title}。`
  }
}

function closeEvidence() {
  evidencePhoto.value = null
}

function submitEvidence() {
  if (!evidencePhoto.value) return
  const { result } = submitPhotoEvidence({
    photoId: evidencePhoto.value.photoId,
    operator: evidenceForm.operator,
    recordId: evidenceForm.recordId,
    bagNo: evidenceForm.bagNo,
    period: evidenceForm.period,
    shotAt: evidenceForm.shotAt,
    evidenceSealNo: evidenceForm.evidenceSealNo,
    content: evidenceForm.content,
  })
  refresh()
  showToast(result.ok, result.message)
  if (result.ok) {
    const photoId = evidencePhoto.value.photoId
    closeEvidence()
    tracePhotoId.value = photoId
    if (result.transferred) tab.value = 'trace'
  }
}

/* ---------------- 选片弹窗 ---------------- */

const pickerVoucher = ref<VoucherView | null>(null)
const pickerForm = reactive({ bagNo: '', period: '', status: '' })

const pickerCandidates = computed<CandidateView[]>(() =>
  candidateViews(state.value, {
    bagNo: pickerForm.bagNo || undefined,
    period: pickerForm.period || undefined,
    status: pickerForm.status || undefined,
  }),
)

function openPicker(v: VoucherView) {
  pickerVoucher.value = v
  pickerForm.bagNo = v.bagNo
  pickerForm.period = ''
  pickerForm.status = ''
}

function closePicker() {
  pickerVoucher.value = null
}

function pickPhoto(c: CandidateView) {
  if (!pickerVoucher.value) return
  const voucher = pickerVoucher.value
  const { result } = claimCandidate({
    photoId: c.photoId,
    voucherId: voucher.voucherId,
    operator: voucher.handler,
  })
  refresh()
  showToast(result.ok, result.message)
  if (result.ok) closePicker()
}

/* ---------------- 跨标签页同步 ---------------- */

let unsubscribe: (() => void) | null = null
onMounted(() => {
  refresh()
  unsubscribe = subscribeClaim(() => refresh())
})
onUnmounted(() => {
  unsubscribe?.()
  if (toastTimer) clearTimeout(toastTimer)
})
</script>

<style scoped>
.claim-head {
  flex-wrap: wrap;
  gap: 12px;
}
.operator-switch {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}
.operator-switch select {
  min-height: 40px;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 6px 10px;
  font: inherit;
  background: #fff;
  min-width: 220px;
}
.claim-guide {
  background: #fff;
  border: 1px solid var(--border);
  border-left: 4px solid var(--brand);
  border-radius: 10px;
  padding: 12px 16px;
  margin: 6px 0 14px;
  font-size: 13px;
  line-height: 1.7;
  color: #33463d;
}
.claim-guide p {
  margin: 0;
}
.claim-guide .guide-rule {
  margin-top: 6px;
  color: var(--muted);
}
.claim-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.claim-tab {
  border: 1px solid var(--border);
  background: #fff;
  border-radius: 999px;
  padding: 9px 16px;
  font-size: 13px;
  cursor: pointer;
  color: #344e40;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
}
.claim-tab.active {
  background: var(--brand);
  border-color: var(--brand);
  color: #fff;
  font-weight: 700;
}
.tab-count {
  font-size: 11px;
  background: rgba(0, 0, 0, 0.08);
  border-radius: 999px;
  padding: 1px 8px;
}
.claim-tab.active .tab-count {
  background: rgba(255, 255, 255, 0.22);
}
.tab-count.alert {
  background: #b42318;
  color: #fff;
}
.claim-filter .filter-actions {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}
.filter-item.grow {
  flex: 1 1 160px;
}
.result-summary {
  font-size: 13px;
  color: var(--muted);
  margin: 4px 0 10px;
  line-height: 1.7;
}
.nowrap {
  white-space: nowrap;
}
.photo-id {
  font-family: 'IBM Plex Mono', monospace;
  font-size: 14px;
  color: #163e32;
}
.bag-no {
  font-family: 'IBM Plex Mono', monospace;
  font-weight: 700;
  background: #e6ede7;
  border-radius: 5px;
  padding: 2px 8px;
  font-size: 12px;
}
.period-tag {
  display: inline-block;
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid transparent;
}
.period-tag[data-period='上午'] {
  background: #fff4e0;
  color: #9a5b06;
  border-color: #f0d3a3;
}
.period-tag[data-period='下午'] {
  background: #e7eefc;
  color: #1f4db5;
  border-color: #c3d3f5;
}
.status-badge {
  display: inline-block;
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 700;
  white-space: normal;
  line-height: 1.5;
}
.badge-free {
  background: #e8f5ec;
  color: #176b3a;
  border: 1px solid #bfe3cb;
}
.badge-used {
  background: #fdecec;
  color: #b42318;
  border: 1px solid #f3c4c0;
}
.badge-transferred {
  background: #e9f0ff;
  color: #1d4ed8;
  border: 1px solid #c2d4fb;
}
.badge-dispute {
  background: #fff4e0;
  color: #9a5b06;
  border: 1px solid #f0d3a3;
}
.badge-released {
  background: #eef2f7;
  color: #475569;
  border: 1px solid #d3dbe6;
}
.owner-link {
  font-weight: 700;
}
.trace-sub {
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
  line-height: 1.5;
}
.claim-row-actions {
  flex-wrap: wrap;
  gap: 4px 10px;
}
.btn.small {
  min-height: 32px;
  padding: 4px 10px;
  font-size: 12px;
}
.evidence-link {
  color: #9a5b06;
}
.release-link {
  color: #b42318;
}
.muted {
  color: var(--muted);
}
.dispute-cell {
  min-width: 220px;
  font-size: 12px;
  line-height: 1.6;
  color: #41554b;
}
.seal-badge {
  display: inline-block;
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 700;
}
.seal-badge.sealed {
  background: #e8f5ec;
  color: #176b3a;
}
.seal-badge.unsealed {
  background: #f1f5f9;
  color: #475569;
}
.section-title {
  font-size: 16px;
  margin: 22px 0 10px;
  color: #163e32;
}
.wb-kind {
  border-radius: 5px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 700;
  background: #e6ede7;
  color: #344e40;
  white-space: nowrap;
}
.wb-kind[data-kind='更正回写'] {
  background: #e9f0ff;
  color: #1d4ed8;
}
.wb-kind[data-kind='退还回写'] {
  background: #f1f5f9;
  color: #475569;
}
.wb-kind[data-kind='签封确认'] {
  background: #e8f5ec;
  color: #176b3a;
}
/* 经办状态卡片 */
.handler-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}
.handler-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px 16px;
  border-top: 4px solid #708c70;
}
.handler-card.p2-transferred-away,
.handler-card.p2-received-transfer {
  border-top-color: #1d4ed8;
}
.handler-card.p2-held {
  border-top-color: #b42318;
}
.handler-card.p2-evidence-pending {
  border-top-color: #b7791f;
}
.handler-card.p2-released-claimable,
.handler-card.p2-released {
  border-top-color: #475569;
}
.handler-card.p2-wait-release {
  border-top-color: #b42318;
}
.handler-card.p2-claimed-after-release {
  border-top-color: #176b3a;
}
.handler-card header {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 8px;
}
.handler-voucher {
  font-size: 12px;
  color: var(--muted);
  font-family: 'IBM Plex Mono', monospace;
}
.handler-headline {
  font-size: 13px;
  line-height: 1.7;
  margin: 0 0 8px;
  font-weight: 600;
}
.handler-next {
  font-size: 12.5px;
  line-height: 1.7;
  color: #41554b;
  margin: 0 0 8px;
}
.handler-next span {
  color: var(--muted);
}
.handler-capability {
  font-size: 12.5px;
  margin: 0;
  padding-top: 8px;
  border-top: 1px dashed var(--border);
}
.cap-yes {
  color: #176b3a;
}
.cap-no {
  color: #b42318;
}
/* 反查 + 更正 双栏 */
.trace-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  gap: 14px;
  align-items: start;
}
.trace-card {
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px;
  min-width: 0;
}
.trace-select-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--muted);
  margin-bottom: 12px;
}
.trace-select-row select {
  flex: 1;
  min-height: 38px;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 6px 10px;
  font: inherit;
  background: #fff;
}
.fact-list {
  display: grid;
  grid-template-columns: 110px 1fr;
  gap: 6px 12px;
  margin: 0 0 10px;
  font-size: 13px;
}
.fact-list dt {
  color: var(--muted);
}
.fact-list dd {
  margin: 0;
  line-height: 1.6;
  word-break: break-word;
}
.reverse-panel h4 {
  margin: 14px 0 6px;
  font-size: 13px;
  color: #163e32;
  border-left: 3px solid var(--brand);
  padding-left: 8px;
}
.trace-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 12px;
}
.correction-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.correction-item {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 10px 12px;
  background: #fafcfb;
  font-size: 12.5px;
  line-height: 1.6;
}
.correction-item.corr-证据成立·已转移 {
  border-color: #c2d4fb;
  background: #f5f8ff;
}
.correction-item.corr-待裁定 {
  border-color: #f0d3a3;
  background: #fffaf1;
}
.correction-item.corr-已驳回 {
  border-color: #d3dbe6;
  background: #f8fafc;
}
.correction-item header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.corr-status {
  font-size: 11px;
  font-weight: 700;
  border-radius: 999px;
  padding: 2px 9px;
  background: #e6ede7;
  color: #344e40;
  white-space: nowrap;
}
.corr-证据成立·已转移 .corr-status {
  background: #e9f0ff;
  color: #1d4ed8;
}
.corr-待裁定 .corr-status {
  background: #fff4e0;
  color: #9a5b06;
}
.corr-已驳回 .corr-status {
  background: #eef2f7;
  color: #475569;
}
.correction-item p {
  margin: 2px 0;
}
.corr-reason {
  color: #41554b;
}
.corr-time {
  color: var(--muted);
  font-size: 11.5px;
}
.corr-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.timeline-title {
  margin-top: 20px;
}
.event-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 420px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0;
}
.event-timeline li {
  display: grid;
  grid-template-columns: 130px 44px 96px 1fr;
  gap: 8px;
  padding: 8px 4px;
  border-bottom: 1px solid #eef2f0;
  font-size: 12px;
  line-height: 1.6;
}
.event-at {
  color: var(--muted);
  font-family: 'IBM Plex Mono', monospace;
  font-size: 11px;
}
.event-actor {
  font-weight: 700;
}
.event-action {
  color: #163e32;
  font-weight: 600;
}
.event-detail {
  color: #41554b;
  grid-column: 4;
}
.event-timeline li[data-kind='conflict'] .event-action {
  color: #b42318;
}
.event-timeline li[data-kind='correction'] .event-action {
  color: #1d4ed8;
}
.event-timeline li[data-kind='seal'] .event-action {
  color: #176b3a;
}
/* 弹窗 */
.claim-modal {
  width: min(640px, 100%);
}
.picker-modal {
  width: min(860px, 100%);
}
.modal-hint {
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.7;
  margin: 0 0 12px;
}
.modal-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 12px;
}
.claim-modal textarea,
.claim-modal select {
  width: 100%;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px;
  font: inherit;
  background: #fff;
}
.modal-actions {
  justify-content: flex-end;
  margin-top: 14px;
}
.picker-filter {
  padding: 10px;
  margin: 0 0 10px;
}
.picker-table {
  max-height: 46vh;
}
/* Toast */
.claim-toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  max-width: min(560px, calc(100vw - 48px));
  border-radius: 10px;
  padding: 12px 16px;
  font-size: 13px;
  line-height: 1.7;
  color: #fff;
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.25);
  z-index: 60;
}
.toast-ok {
  background: #173c32;
  border-left: 4px solid #4c9a6d;
}
.toast-err {
  background: #7a1d14;
  border-left: 4px solid #ef6b5e;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
@media (max-width: 980px) {
  .trace-grid {
    grid-template-columns: 1fr;
  }
  .modal-grid {
    grid-template-columns: 1fr;
  }
  .event-timeline li {
    grid-template-columns: 110px 40px 1fr;
  }
  .event-detail {
    grid-column: 1 / -1;
  }
}
</style>
