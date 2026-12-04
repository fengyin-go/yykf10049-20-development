# 野外采样本

野外采样员离线记录采样点位和样品编号，封袋后拍照留证，回网后核对本机留存记录并同步提交。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 采样点位 | `location` | 采样点位 | 点位编号、经纬度值、海拔高度 |
| 样品登记 | `specimen` | 样品 | 样品编号、样品类型、采集深度 |
| 封袋记录 | `bag` | 封袋 | 封袋编号、含样品数、封袋时间 |
| 现场拍照 | `photo` | 照片 | 照片编号、拍摄时间、拍摄对象 |
| 路线记录 | `route` | 路线 | 路线编号、起点坐标、终点坐标 |
| 环境条件 | `env_cond` | 环境条件 | 记录时间、温度读数、湿度读数 |
| 地层描述 | `stratum` | 地层 | 描述编号、地层深度、岩性类型 |
| 工具管理 | `tool` | 工具 | 工具名称、规格型号、领用状态 |
| 污染防控 | `contamination` | 污染防控 | 防控编号、风险类型、防控措施 |
| 流转链条 | `chain` | 流转 | 流转编号、样品编号、交接人员 |
| 标签打印 | `label` | 标签 | 标签编号、标签格式、打印数量 |
| 保存条件 | `preserve` | 保存条件 | 条件编号、温度范围、湿度范围 |
| 出发清单 | `checklist` | 出发清单 | 清单编号、任务区域、装备项目 |
| 回网同步 | `sync` | 回网同步 | 同步批次、同步时间、同步条数 |
| 平行样品 | `duplicate` | 平行样 | 平行编号、原始样品、采样比例 |
| 盲样插入 | `blind` | 盲样 | 盲样编号、插入批次、插入位置 |
| 钻孔记录 | `borehole` | 钻孔 | 钻孔编号、开孔直径、终孔深度 |
| 水样采集 | `water_sample` | 水样 | 水样编号、采样深度、浊度值NTU |
| 气体检测 | `gas` | 气体检测 | 检测位置、气体类型、浓度读数 |
| 地质素描 | `geo_desc` | 地质素描 | 素描编号、素描对象、岩石类型 |

## 照片认领候选与封袋补证（专项流程）

`/photo-claim`（照片认领候选）与 `/bag-supplement`（封袋补证清单）是一组跨「现场拍照 / 封袋记录」的专项流程页，
入口也挂在侧边导航以及「现场拍照」「封袋记录」模块页的入口条上。它解决「现场拍照没有检索未认领封签入口」的问题：

- **候选检索**：照片候选按`袋号`（如 B11）与`拍摄时段`（上午 / 下午）筛选，结果同时展示拍摄时段、认领状态
  （未认领 / 已认领·已被使用 / 争议中 / 已更正转移 / 已退还）与当前归属来源（成袋凭证、认领编号、经办），可一键追查台账。
- **唯一认领**：同一张照片只能被一份成袋凭证认领。认领在领域层一次同步检查并落账，并发或重复操作只有一次合法生效
  （同一凭证重复认领幂等；其他凭证认领被拒并留冲突记录）。
- **回写与签封**：认领结果写入封袋补证清单与回写记录；负责人只能凭凭证上**当前有效**的照片凭据「确认签封」，
  签封后凭据锁定，不能换片或退还。
- **错属更正**：经办（乙）在 P2 上提交实际拍摄记录，系统按袋号 / 时段 / 拍摄时间自动核验；核验通过即把 P2
  从误领的甲凭证更正转移到持有拍摄凭据的乙凭证，并生成更正单与事件时间线。两位经办在「照片反查 · 更正追查」页
  都能看到更正结果，以及自己原单是否仍可处理（甲的原单不会自动顺延到下一张照片，需手动改选 P1 补证）。
- **退还分支**：甲也可主动退还 P2，候选重新开放后乙再认领；更正被驳回时同样走「等甲退还后乙办理」的路径，
  页面用不同状态卡区分「已转给有拍摄凭据的一袋」与「等待退还」。
- **反查**：任意照片可反查对应的成袋凭证、封袋编号、经办、认领/更正历史，以及封签编号、签封时间与确认人。

场景播种数据固定为：袋号 `B11` 上午 `P1`（未认领）、下午 `P2`（已被甲的凭证 `V-B11-J` / `BAG-1101` 认领）；
乙的凭证为 `V-B11-Y` / `BAG-1102`，持有 P2 的拍摄记录 `SHOT-REC-YI-P2`（封签号 `SF-Y-02`）。
数据保存在独立的 localStorage 键 `field-sampler:photo-claim:v1`，页内「重置场景」可回到初始故事态；
页面外也可通过 `window.photoClaimApi`（`query / claim / submitEvidence / adjudicate / release / confirmSeal /
reverseLookup / handlerStatuses / reset` 等）驱动同一套领域规则。业务规则全部在
`frontend/src/domain/photo-claim.ts`（纯函数、无 Vue 依赖），持久化与跨标签页同步在
`frontend/src/api/photo-claim-service.ts`，界面在 `frontend/src/views/PhotoClaimView.vue`。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `field-sampler:entries` 这一项，或调用 `resetModule(模块)`。
