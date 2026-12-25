# dsh-role-subagents

当前版本：0.1.4

为 DeepSeek Harness「编排模式」（预设 ID `orchestrator`）的三类角色子 agent —— 计划（`subagent_plan`）、执行（`subagent_exec`）、验收（`subagent_verify`）—— 提供模型与推理档位配置面板和角色预设；正向验收与反向验收合并共用「验收」角色。

## 功能

- **设置页入口**：设置左侧导航「编排模式」（`settings.section`），内含三张标签卡（Tab）：「模型设置」（默认页签：计划 / 执行 / 验收各一张卡片，分别选择模型与推理档位，也可选「跟随主会话模型」与「默认档位」，正反验收共用「验收」卡片）、「模式说明」（三种角色分工、正向与反向验收区别、主会话默认选 `mode` 规则与谁有权指定）、「如何使用」（三步上手、可一键复制的常用话术示例、模型与档位搭配说明）。支持鼠标点击与键盘方向键切换；未保存改动时「模型设置」页签显示小圆点提示且草稿跨页签保留。
- **保存即生效**：配置保存在 `<DSH_HOME>/storages/dsh-role-subagents/roles.json`（也可用环境变量或插件配置指定存储目录）。保存后下一次派活立即生效，无需重启 DSH 或重开会话，不影响已在运行的子 agent。
- **档位下拉联动**：模型与推理档位列表来自宿主实时模型目录（`llm.listModels` / `llm.resolveModelInfo`）。保存前在宿主侧校验 provider、模型和档位合法性，不合法不写入。
- **自包含预设与工具装配**：插件加载时运行时自动完成三件配套的事——
  1. 若宿主还没有 `orchestrator`（「编排模式」）预设，自动注册包内自带的完整 `orchestrator` 预设（含编排人设、工具分组、`tool-subagent` 默认 `modelSelection: false` 跟随主会话路由，以及内置硬编排守卫 `dsh-role-subagents/enforce-orchestrator`）；宿主已有同名预设时保持外部配置不动。
  2. 注册 `orch-plan` / `orch-exec` / `orch-verify` 三个角色子预设（负责各自职责提示词），并把 `subagent_plan` / `subagent_exec` / `subagent_verify` 挂到 `orchestrator` 预设下，其它预设不受影响。
  3. 自动将这三个内部角色预设从模式下拉列表（`agentPresets.list()`）中隐藏，仍可被角色工具按 id 挂载。卸载插件时会回收插件自己注册的预设与工具行并恢复下拉列表。
- **合并后的验收模式参数（`mode`）与默认规则**：`subagent_verify`（绑定 `orch-verify`）支持可选参数 `mode`（`"verify"` / `"reverse"`）。工具层面 `mode` 缺省为正向封闭条款验收（不自行加码），`"reverse"` 为反向证伪（工具代码自动向子任务 prompt 注入反向简报 `REVERSE_MODE_BRIEF`：攻击命题边界、带正向对照、核查拒绝时零子代理等副作用、区分 `CONFIRMED_ISSUE / HELD / UNVERIFIED`）。**编排模式主提示词的默认调度规则**：凡代码行为变更，主会话默认传 `mode: "reverse"`，并必须把验收点浓缩成 **3–5 条可证伪命题**（含命题内容、探测目标/路径、通过条件）放进 prompt；纯文案、注释、文档或单行简单配置改动才走默认正向省开销。两种模式统一在第一行输出 `VERDICT: PASS / FAIL / BLOCKED`（反向模式下 `PASS` = 在已测命题范围内未被推翻、`FAIL` = 复现反例缺陷并附最小复现）。若升级自曾含第四角色的版本，`roles.json` 下次读取/保存会自动清掉多余 `reverse` 键并保留原 `verify` 配置，`orch-reverse` 预设不再注册。
- **调用方不可改路由**：`plan` / `exec` 工具入参只有 `description` / `prompt` / `name`；`verify` 多一个可选 `mode`（枚举 `verify` / `reverse`）。全部 `additionalProperties: false` 并在 `execute` 内自做参数 schema 校验，拒绝一切模型参数与非法参数（报 `INVALID_ARGS`、零子代理产生）。

## 吸收的工作流方法：任务分级 / 有限分析 / 小步快验证

参考社区预设 **「迭代分析模式」（ID `lim-any`，DSH 广场标题“大型任务拆分器——有界思考、小任务、快验证”，发布者 `1614757134`，链接 <https://dshdesktop.com/preset/zh/p/large-task-splitter-bounded-thinking-small-tasks-fast-verification-7ec5f6>）** 的任务分级与有界思考方法改写融合；原包内未声明开源许可证，此处只吸收方法理念并以本插件的编排语境重新表述，不整段复制其提示词或代码。

融合落点（由 `lib/method-prompts.js` 统一维护，保证包内预设与运行时角色预设同源）：

- **`orchestrator` 主提示词**：新增 `Bounded sizing and fast verification` 小节——先用 `todo_write` 记轻量切片账本；一次有边界的拆解分析（深挖交给 worker）；按“最小可独立验证交付”切分（不把共享文件/不变量的步骤切碎）；验证失败发回原 worker 原地最小修复，用户追加需求按领域轨道增量堆叠而不推翻全局计划。**保留**根会话禁做工具的硬约束与最多 3 轮修复上限。
- **`orch-plan`**：一次有界分析定目标/验收/领域边界/不变量，未知项给最便宜的探测方案而非无尽调研；切片按最小可独立验证粒度划分。
- **`orch-exec`**：小步修改—立即验证循环；项目有测试框架时新行为/缺陷先写表征测试（红→绿）；失败原地最小改动重跑，不扩大范围、不推倒重来。
- **`orch-verify` 与工具描述**：内置正（封闭条款不自行加码）反（证伪与反例探测）两套纪律，由 `subagent_verify` 的 `mode` 参数触发并由工具代码硬注入反向简报；两种模式首行统一 `VERDICT: PASS / FAIL / BLOCKED` 格式。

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
