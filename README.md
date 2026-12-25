# dsh-role-subagents

当前版本：0.1.3

为 DeepSeek Harness「编排模式」（预设 ID `orchestrator`，原显示名「分解委派模式」）的三类角色子 agent —— 计划（`subagent_plan`）、执行（`subagent_exec`）、验收（`subagent_verify`）、反向验收（`subagent_reverse`）—— 提供独立的模型与推理档位配置面板和角色预设。

## 功能

- **设置页入口**：设置左侧导航「编排模式」（原「角色子智能体」）（`settings.section`），计划 / 执行 / 验收 / 反向验收各一张卡片，分别选择模型与推理档位，也可选「跟随主会话模型」与「默认档位」。
- **保存即生效**：配置保存在 `<DSH_HOME>/storages/dsh-role-subagents/roles.json`（也可用环境变量或插件配置指定存储目录）。保存后下一次派活立即生效，无需重启 DSH 或重开会话，不影响已在运行的子 agent。
- **档位下拉联动**：模型与推理档位列表来自宿主实时模型目录（`llm.listModels` / `llm.resolveModelInfo`）。保存前在宿主侧校验 provider、模型和档位合法性，不合法不写入。
- **自包含预设与工具装配**：插件加载时运行时自动完成三件配套的事——
  1. 若宿主还没有 `orchestrator`（「编排模式」）预设，自动注册包内自带的完整 `orchestrator` 预设（含编排人设、工具分组、`tool-subagent` 默认 `modelSelection: false` 跟随主会话路由，以及内置硬编排守卫 `dsh-role-subagents/enforce-orchestrator`）；宿主已有同名预设时保持外部配置不动。
  2. 注册 `orch-plan` / `orch-exec` / `orch-verify` 三个角色子预设（负责各自职责提示词），并把 `subagent_plan` / `subagent_exec` / `subagent_verify` 挂到 `orchestrator` 预设下，其它预设不受影响。
  3. 自动将这三个内部角色预设从模式下拉列表（`agentPresets.list()`）中隐藏，仍可被角色工具按 id 挂载。卸载插件时会回收插件自己注册的预设与工具行并恢复下拉列表。
- **反向验收角色（`subagent_reverse` / `orch-reverse`）**：专门试图推翻结论而非确认流程——攻击参数与契约边界（走真实调用管线并做正向对照，避免“全拒绝误判”）、检查副作用（被拒绝的调用必须产生零子代理/零残留进程）、构造反例与属性探测；每条结论区分 `CONFIRMED_ISSUE`（已复现缺陷）/ `HELD`（在已测范围内证伪失败）/ `UNVERIFIED`，首行按 `REVERSE_VERDICT: CLEAN / BUGS_FOUND / BLOCKED` 输出。允许在临时目录写探针脚本但不得改业务源码，结束后清理临时物。它与正向验收（`subagent_verify` 按封闭条款判 `VERDICT: PASS / FAIL / BLOCKED`）互补，内部角色预设同样从模式下拉框隐藏。
- **调用方不可改路由**：三个角色工具的入参只有 `description` / `prompt` / `name`（`additionalProperties: false`），不接受模型参数，避免主会话在派活时绕过面板配置。

## 吸收的工作流方法：任务分级 / 有限分析 / 小步快验证

参考社区预设 **「迭代分析模式」（ID `lim-any`，DSH 广场标题“大型任务拆分器——有界思考、小任务、快验证”，发布者 `1614757134`，链接 <https://dshdesktop.com/preset/zh/p/large-task-splitter-bounded-thinking-small-tasks-fast-verification-7ec5f6>）** 的任务分级与有界思考方法改写融合；原包内未声明开源许可证，此处只吸收方法理念并以本插件的编排语境重新表述，不整段复制其提示词或代码。

融合落点（由 `lib/method-prompts.js` 统一维护，保证包内预设与运行时角色预设同源）：

- **`orchestrator` 主提示词**：新增 `Bounded sizing and fast verification` 小节——先用 `todo_write` 记轻量切片账本；一次有边界的拆解分析（深挖交给 worker）；按“最小可独立验证交付”切分（不把共享文件/不变量的步骤切碎）；验证失败发回原 worker 原地最小修复，用户追加需求按领域轨道增量堆叠而不推翻全局计划。**保留**根会话禁做工具的硬约束与最多 3 轮修复上限。
- **`orch-plan`**：一次有界分析定目标/验收/领域边界/不变量，未知项给最便宜的探测方案而非无尽调研；切片按最小可独立验证粒度划分。
- **`orch-exec`**：小步修改—立即验证循环；项目有测试框架时新行为/缺陷先写表征测试（红→绿）；失败原地最小改动重跑，不扩大范围、不推倒重来。
- **`orch-verify` 与工具描述**：按封闭验收条款选最省时的决定性命令逐项核验；条款外边界只记入 `RISKS` 备注、不单独判 `FAIL`；`VERDICT: PASS / FAIL / BLOCKED` 格式不变。

**刻意不吸收** `lim-any` 中与分解委派冲突的配置：主会话直接读写/跑终端、普通 `subagent` 的 `modelSelection: true` 与 `modelDiscovery: true`、`tool-web` 放开 `fetch: true`、“拿不准就按大型任务过度拆碎”以及“不做整体规划”的口号。

注：若宿主 profile 已经自定义了外部 `orchestrator` 预设，插件遵循不覆盖原则——主会话提示词需把该小节加到宿主外部预设里（`dsh-role-subagents` 自带预设只影响没有外部 `orchestrator` 的环境）；三个角色子预设提示词与工具描述始终由本插件运行时注册提供。

## 默认行为

首次生成配置时三个角色默认均为「跟随主会话模型 + 默认档位」，开箱可用、不绑定特定 provider 或模型。需要固定某角色用哪个 `<providerID>/<modelID>` 和档位时，在设置页改选并保存即可。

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

```bash
npm run check
npm test
```

## License

MIT
