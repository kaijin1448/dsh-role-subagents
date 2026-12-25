# dsh-role-subagents

为 DeepSeek Harness「分解委派模式」（`orchestrator`）的三类角色子 agent —— 计划（`subagent_plan`）、执行（`subagent_exec`）、验收（`subagent_verify`）—— 提供独立的模型与推理档位配置面板和角色预设。

## 功能

- **设置页入口**：设置左侧导航「角色子智能体」（`settings.section`），计划 / 执行 / 验收各一张卡片，分别选择模型与推理档位，也可选「跟随主会话模型」与「默认档位」。
- **保存即生效**：配置保存在 `<DSH_HOME>/storages/dsh-role-subagents/roles.json`（也可用环境变量或插件配置指定存储目录）。保存后下一次派活立即生效，无需重启 DSH 或重开会话，不影响已在运行的子 agent。
- **档位下拉联动**：模型与推理档位列表来自宿主实时模型目录（`llm.listModels` / `llm.resolveModelInfo`）。保存前在宿主侧校验 provider、模型和档位合法性，不合法不写入。
- **角色子预设自注册**：插件运行时向 `agentPresets` 注册 `orch-plan` / `orch-exec` / `orch-verify` 三个内部角色预设（负责各自职责提示词），并把 `subagent_plan` / `subagent_exec` / `subagent_verify` 挂到 `orchestrator` 预设下，其它预设不受影响。这三个内部预设默认从模式下拉列表（`agentPresets.list()`）中隐藏，仍可被角色工具按 id 挂载。
- **调用方不可改路由**：三个角色工具的入参只有 `description` / `prompt` / `name`（`additionalProperties: false`），不接受模型参数，避免主会话在派活时绕过面板配置。

## 默认行为

首次生成配置时三个角色默认均为「跟随主会话模型 + 默认档位」，开箱可用、不绑定特定 provider 或模型。需要固定某角色用哪个 `<providerID>/<modelID>` 和档位时，在设置页改选并保存即可。

## 安装

通过 DSH 插件管理安装本仓库（或仓库 tarball），重启 DSH 后生效（面板客户端脚本与角色工具需要在启动时挂载）：

```bash
dsh plugin --profile <profile> add git+https://github.com/kaijin1448/dsh-role-subagents.git
```

前提：宿主 profile 中已有 `orchestrator`（分解委派）预设。若预设里没有 `orchestrator`，面板仍可用，但三个角色派活工具不会挂载（宿主日志会给出提示）。

## 与 DSH 原生子 agent 设置的关系

- 角色子 agent 的模型与档位**只读取本插件的 `roles.json`**，不读取 DSH 原生「设置 → 子智能体」的模型选择配置。
- 本插件不修改普通 `subagent` 工具的路由行为（普通 `subagent` 是否可选模型由宿主预设自身的配置决定）。
- 若 profile 已通过 `cordis.patch.yml` 手工挂载了 `role-subagent-tools` 或同名角色预设，运行时注册会自动识别并跳过，不会重复注册，卸载本插件时也不会删除外部手工挂载的条目。

## 开发与测试

```bash
npm run check
npm test
```

## License

MIT
