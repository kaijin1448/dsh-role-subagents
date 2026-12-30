# dsh-role-subagents

当前版本：0.1.12

为 DeepSeek Harness「编排模式」（预设 ID `orchestrator`）的三类角色子 agent —— 计划（`subagent_plan`）、执行（`subagent_exec`）、验收（`subagent_verify`）—— 提供模型与推理档位配置面板和角色预设；正向验收与反向验收合并共用「验收」角色。

## 功能

- **设置页入口**：设置左侧导航「编排模式」（`settings.section`），内含三张标签卡（Tab）：「模型设置」（默认页签：计划 / 执行 / 验收各一张卡片，分别选择模型与推理档位，也可选「跟随主会话模型」与「默认档位」，正反验收共用「验收」卡片；另有一个全局「统一供应商」卡片，按三个角色当前各自模型筛出同时提供全部模型的供应商，每个候选供应商显示一颗「一键统一到 <供应商>」按钮，点一下即把计划 / 执行 / 验收三个角色的 provider 同时切到该供应商并保留各自 model ID（当前已统一的显示为禁用的「当前供应商 · <供应商>」）；角色尚未固定 provider/model 或目录无共同供应商时清楚提示不可用；若目标模型不支持某角色当前固定档位，经确认后仅将不兼容角色重置为默认档位）、「模式说明」（三种角色分工、正向与反向验收区别、主会话默认选 `mode` 规则与谁有权指定）、「如何使用」（三步上手、可一键复制的常用话术示例、模型与档位搭配说明）。支持鼠标点击与键盘方向键切换；未保存改动时「模型设置」页签显示小圆点提示且草稿跨页签保留。
- **保存即生效**：配置保存在 `<DSH_HOME>/storages/dsh-role-subagents/roles.json`（也可用环境变量或插件配置指定存储目录）。保存后下一次派活立即生效，无需重启 DSH 或重开会话，不影响已在运行的子 agent。
- **档位下拉联动**：模型与推理档位列表来自宿主实时模型目录（`llm.listModels` / `llm.resolveModelInfo`）。保存前在宿主侧校验 provider、模型和档位合法性，不合法不写入。
- **自包含预设与工具装配**：插件加载时运行时自动完成三件配套的事——
  1. 若宿主还没有 `orchestrator`（「编排模式」）预设，自动注册包内自带的完整 `orchestrator` 预设（含编排人设、工具分组、`tool-subagent` 默认 `modelSelection: false` 跟随主会话路由，以及内置硬编排守卫 `dsh-role-subagents/enforce-orchestrator`）；宿主已有同名预设时保持外部配置不动。
  2. 注册 `orch-plan` / `orch-exec` / `orch-verify` 三个角色子预设（负责各自职责提示词），并把 `subagent_plan` / `subagent_exec` / `subagent_verify` 挂到 `orchestrator` 预设下，其它预设不受影响。
  3. 自动将这三个内部角色预设从模式下拉列表（`agentPresets.list()`）中隐藏，仍可被角色工具按 id 挂载。卸载插件时会回收插件自己注册的预设与工具行并恢复下拉列表。
- **合并后的验收模式参数（`mode`）与按风险默认规则**：`subagent_verify`（绑定 `orch-verify`）支持可选参数 `mode`（`"verify"` / `"reverse"`）。工具层面 `mode` 缺省为正向封闭条款验收（不自行加码），`"reverse"` 为反向证伪（工具代码自动注入反向简报 `REVERSE_MODE_BRIEF`）。**主会话默认调度规则**：小改动且 worker 自验充分时直接采信；需要独立验收的常规代码行为默认走 `mode: "verify"` 封闭条款快验；只有安全/权限/破坏性数据、共享协议/接口契约等高风险改动、用户明确要求反向验收、或验收反复争议时才用 `mode: "reverse"` 并给 **3–5 条可证伪命题**。两种模式首行统一 `VERDICT: PASS / FAIL / BLOCKED`。若升级自曾含第四角色的版本，`roles.json` 下次读取/保存会自动清掉多余 `reverse` 键并保留原 `verify` 配置。
- **调用方不可改路由**：`plan` / `exec` 工具入参只有 `description` / `prompt` / `name`；`verify` 多一个可选 `mode`（枚举 `verify` / `reverse`）。全部 `additionalProperties: false` 并在 `execute` 内自做参数 schema 校验，拒绝一切模型参数与非法参数（报 `INVALID_ARGS`、零子代理产生）。`name` 会传给宿主子代理目录；瞬时故障重试使用 `-r2` / `-r3` 后缀避免重名冲突。
- **同步阻塞派活（替代 `wait_agent` 轮询）**：`subagent_plan` / `subagent_exec` / `subagent_verify` 使用宿主 `startActivation` 的 `delivery: 'caller'` 并 `await activation.result`——工具调用一直等到子代理完成，直接把它的最终报告作为工具结果返回。主会话不会被中途进度消息或超时反复唤醒，也不再需要 `wait_agent` / `list_agents` 轮询；在一条回复里同时发出多个互不冲突的 `subagent_exec` 即可真并发执行、整批返回。
- **工具内瞬时故障自动重试**：子代理遇到网关 400 `Upstream request failed` / `upstream_error`、`ECONNRESET`、连接超时、流空闲超时、HTTP2 流错误、429/5xx 等瞬时故障时，工具内部按 15s / 35s 退避自动重试（最多 3 次尝试），不再由根会话在故障窗口内反复从零派新 worker；401 鉴权失败直接报错，不做无效重试。子请求默认 `maxTokens` 上限 32768（避免继承 128k 输出预算撑爆上游窗口），并传 `maxDepth` 禁止子代理继续套娃；单次尝试超 30 分钟主动终止防失控。取消根会话会通过 `exec.signal` 立即级联终止子代理。
- **结构性强制派工 + 根白名单工具目录 + 根/角色双层硬守卫**：插件在宿主入口即安装 `installOrchestratorGuard`（即使 profile 静态声明了 `orchestrator` 预设也生效）。根会话**不允许任何工作工具**：`read`/`write`/`edit`/`apply_patch`/`glob`/`grep`/`pwsh`/`bash`/`run_code`/`read_image`/`web_search`/`web_fetch`/CUA/`mcp__context-mode__ctx_execute`/`ctx_batch` 以及泛用派活/循环工具（`subagent`/`subagent_fork`/`workflow`/`ralph`/`wait_agent`/`list_agents`/`send_message`/`interrupt_agent`/`create_goal`/`codebuddy_ask`）一律在执行前硬拒，并由宿主 `getAll(agent)` 枚举做**严格白名单目录掩码**——根只能看到 `subagent_plan`/`subagent_exec`/`subagent_verify`/`todo_write`/`ask_user_question`/`exit_plan_mode`/`get_goal`/`update_goal`/`memory_*`/`skill`（约 12 个，schema 约 5–8KB）。原因：实测放开轻量工作工具后 flash 类根模型会自己连调 300–570 次工具、一次都不派 worker，因此查证/改代码/跑命令/验收全部改走同步角色工具。守卫按**实时组合预设**（`agentPresets.composedPreset(agent.ctx)`）判定，不依赖可能过期的 session header（切换到极简等模式后 header 仍写 orchestrator）；`getAll(agent)` 只用于首次装配前的临时判断，宿主写入 `request/header` 后，以其中实际发给模型的 `header.tools` 为最终依据。只有实时预设为 `orchestrator` 且三个角色工具真的进入模型请求才启用严格白名单，否则立即 fail-open 并撤销旧掩码，避免根会话既无法工作又无法派工。角色 worker 保留完整工作/Office/REA/MCP 工具，但仍禁用 `send_message`/`ask_user_question`/`codebuddy_ask`/`create_goal`/`subagent*`/`workflow`/`ralph`/`wait_agent`/`ctx_resume` 并从目录移除（宿主层工具仅从角色预设移除不够）。
- **派活纪律与回执**：小任务也直接交给一个角色 worker 做完（查证用 `subagent_plan`、执行用 `subagent_exec`），不为一处小改开多阶段流水线；同一回复可并发派多个互不冲突的角色工具调用（同批最多 4 片），同文件/共享不变式合并或串行；非轻量任务先记紧凑 `todo_write` 账本（切片/角色/文件/批次/依赖/验收）；每片 brief 必含文件范围（或唯一绝对根目录）、可改不变式、依赖假设、封闭验收与检查命令、软预算止损（默认约 10–15 分钟 / 25 次工具调用，到点停手报断点）、收尾清理；plan/exec worker 最终报告前两行固定 `STATUS: ready|blocked|failed` 与 `FILES: <路径|none>`，verify 首行固定 `VERDICT: PASS|FAIL|BLOCKED`。只有 `STATUS: ready` 且带 `FILES`、或 `VERDICT: PASS` 才判定业务完成；缺失回执、未知状态、空报告、blocked/failed 都标为 error，不再把宿主进程 completed 当成任务完成。普通重试最多 2 次后标 blocked；瞬时网络/网关错误已在工具内自动退避重试不重派；需求更正立即停手。
- **任务预算机制**：三层预算——①每片硬预算由角色工具执行（默认 `plan` 约 12 分钟、`exec` 约 20 分钟、`verify` 约 12 分钟，可用插件 config `budgetsMs` / `budgetMinutes` 覆盖），到点强制终止并在 5 秒宽限期抓取 partial 输出；②worker 契约写入硬预算与约 75% 软目标（~25 次工具调用），到点先收尾报告完成/未完成/卡点；③根提示词目标级预算：每片 brief 必写预算，单目标超过约 8 片、或 2 次聚焦重试/3 轮修复仍未验收通过时停下向用户报告，不再继续派 worker。token/成本硬上限暂不做（易误杀长构建），如需可后续接入用量软阈值。
- **运行时巡检减负**：角色预设巡检默认间隔 15 秒，已挂载工具时跳过 `registry.diagnostic` 全树诊断。

## 吸收的工作流方法：任务分级 / 有限分析 / 小步快验证

参考社区预设 **「迭代分析模式」（ID `lim-any`，DSH 广场标题“大型任务拆分器——有界思考、小任务、快验证”，发布者 `1614757134`，链接 <https://dshdesktop.com/preset/zh/p/large-task-splitter-bounded-thinking-small-tasks-fast-verification-7ec5f6>）** 的任务分级与有界思考方法改写融合；原包内未声明开源许可证，此处只吸收方法理念并以本插件的编排语境重新表述，不整段复制其提示词或代码。

融合落点（由 `lib/method-prompts.js` 统一维护，保证包内预设与运行时角色预设同源）：

- **`orchestrator` 主提示词**：新增 `Bounded sizing, batching and dispatch discipline` 小节——轻量自做/重活派工尺寸规则、同轮批处理、`todo_write` 紧凑账本、最小可独立验证切分、派活五要素+预算止损+收尾清理、STATUS/FILES 与 VERDICT 回执驱动、瞬时故障工具内重试不重派、普通重试最多 2 次/修复最多 3 轮、需求更正立即停手。根会话不直接使用任何工作工具，查证与执行全部经同步角色工具；泛用派活/循环工具同样硬禁。
- **`orch-plan`**：硬预算约 15–20 次工具调用内收敛目标/验收/领域边界/不变量，禁止 30–40 分钟全仓漫游；未知项给最便宜的探测方案而非无尽调研；切片按最小可独立验证粒度划分。
- **`orch-exec`**：小步修改—立即验证循环；项目有测试框架时新行为/缺陷先写表征测试（红→绿）；失败原地最小改动重跑，不扩大范围、不推倒重来。
- **`orch-verify` 与工具描述**：内置正（封闭条款不自行加码）反（证伪与反例探测）两套纪律，由 `subagent_verify` 的 `mode` 参数触发并由工具代码硬注入反向简报；两种模式首行统一 `VERDICT: PASS / FAIL / BLOCKED` 格式。

**刻意不吸收** `lim-any` 中与分解委派冲突的配置：主会话直接读写/跑终端、普通 `subagent` 的 `modelSelection: true` 与 `modelDiscovery: true`、`tool-web` 放开 `fetch: true`、“拿不准就按大型任务过度拆碎”以及“不做整体规划”的口号。

注：若宿主 profile 已经静态自定义了外部 `orchestrator` 预设，插件遵循不覆盖其预设树的原则；但宿主入口的 `installOrchestratorGuard`、工具目录裁剪与角色工具同步契约仍然生效，建议同步把静态预设的 persona 更新为新版（本仓库本次已同步本机 profile）。三个角色子预设提示词与工具描述始终由本插件运行时注册提供。

## 默认行为

首次生成配置时三个角色默认均为「跟随主会话模型 + 默认档位」，开箱可用、不绑定特定 provider 或模型。「默认档位」通过显式清除父会话继承的 `reasoningEffort`，让目标模型适配器使用自己的默认值，不会误继承主会话的 high/xhigh。需要固定某角色用哪个 `<providerID>/<modelID>` 和档位时，在设置页改选并保存即可。

## 安装

通过 DSH 插件管理安装本仓库（或仓库 tarball），重启 DSH 后生效（面板客户端脚本与角色工具需要在启动时挂载）：

```bash
dsh plugin --profile <profile> add git+https://github.com/kaijin1448/dsh-role-subagents.git
```

无需预装配套预设：宿主缺少 `orchestrator`（分解委派）预设时，插件会自动注册内置的 `orchestrator` 预设与硬编排守卫；宿主已提供 `orchestrator` 时则沿用宿主现有预设。`subagent_plan` / `subagent_exec` / `subagent_verify` 与内部角色预设均由插件在运行时自动装配。

## 与 DSH 原生子 agent 设置的关系

- 角色子 agent 的模型与档位**只读取本插件的 `roles.json`**，不读取 DSH 原生「设置 → 子智能体」的模型选择配置。
- 本插件不修改宿主已有 `orchestrator` 预设里的普通 `subagent` 配置；包内自带的 `orchestrator` 预设中 `tool-subagent` 保持默认 `modelSelection: false`（普通 `subagent` 跟随主会话模型与档位）。
- 若 profile 已通过 `cordis.patch.yml` 手工挂载了 `role-subagent-tools` 或同名角色预设，运行时注册会自动识别并跳过，不会重复注册，卸载本插件时也不会删除外部手工挂载的条目。

## 开发与测试

### 本次问题修复记录

- 根锁死：旧守卫只看内部工具注册表；现改为同时监听宿主真实 `request/header`，角色工具未进入模型请求时立即解除根白名单。
- 假成功：旧回执解析默认 `completed`；现改为默认 error，只接受明确的 `STATUS: ready + FILES` 或 `VERDICT: PASS`。
- 路由口径：旧实现省略档位后被宿主补回父会话档位；现与原生 `tool-subagent` 一样显式写入 `reasoningEffort: undefined`，恢复模型默认档位语义。
- 重试与命名：401 不再归类为瞬时故障；调用方 `name` 正式传入 `startActivation`，自动重试追加短后缀避免目录重名。
- 提示词维护：宿主 `dsh-persona` 使用 `prefix || text`，旧配置保存两份相同内容；现只保留 `prefix` 单一来源，避免重复维护和误判为双份注入。
- 安装混装：本机 generation 的代码与 `package.json` / `generation.json` 版本统一为 0.1.12，并同步静态 `orchestrator` 守卫和 persona 配置。
- 守卫无限递归（卡死根因）：`tools/change` 回调里 `syncAll()` → `syncMask()` → `restrict()` / `getAll()` 会同步再触发 `tools/change`，形成无限递归（实测栈深 2600+ 帧），占满 harness 事件循环，表现为子会话完成后没有 `tool/result`、超时计时器不触发、新请求 `Failed to fetch`；现给 `syncAll` 加 `syncingAll` 重入保护，并把 `tools/change` 触发的同步延后一拍（`setTimeout 0`），避免在宿主 `tools.getAll()` 的 `callRoot` 窗口内重入根工具表（否则宿主抛 `ToolCompositionError`、回合直接报错）。

```bash
npm run check
npm test
```

## License

MIT
