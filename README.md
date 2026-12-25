# dsh-role-subagents

为 DeepSeek Harness「分解委派模式」（`orchestrator`）的三类角色子 agent —— 计划（`subagent_plan`）、执行（`subagent_exec`）、验收（`subagent_verify`）—— 提供独立的模型与推理档位配置面板和角色预设。

## 功能

- **设置页入口**：设置左侧导航「角色子智能体」（`settings.section`），计划 / 执行 / 验收各一张卡片，分别选择模型与推理档位，也可选「跟随主会话模型」与「默认档位」。
- **保存即生效**：配置保存在 `<DSH_HOME>/storages/dsh-role-subagents/roles.json`（也可用环境变量或插件配置指定存储目录）。保存后下一次派活立即生效，无需重启 DSH 或重开会话，不影响已在运行的子 agent。
- **档位下拉联动**：模型与推理档位列表来自宿主实时模型目录（`llm.listModels` / `llm.resolveModelInfo`）。保存前在宿主侧校验 provider、模型和档位合法性，不合法不写入。
- **自包含预设与工具装配（0.1.2 起）**：插件加载时运行时自动完成三件配套的事——
  1. 若宿主还没有 `orchestrator`（「分解委派模式」）预设，自动注册包内自带的完整 `orchestrator` 预设（含编排人设、工具分组、`tool-subagent` 默认 `modelSelection: false` 跟随主会话路由，以及内置硬编排守卫 `dsh-role-subagents/enforce-orchestrator`）；宿主已有同名预设时保持外部配置不动。
  2. 注册 `orch-plan` / `orch-exec` / `orch-verify` 三个角色子预设（负责各自职责提示词），并把 `subagent_plan` / `subagent_exec` / `subagent_verify` 挂到 `orchestrator` 预设下，其它预设不受影响。
  3. 自动将这三个内部角色预设从模式下拉列表（`agentPresets.list()`）中隐藏，仍可被角色工具按 id 挂载。卸载插件时会回收插件自己注册的预设与工具行并恢复下拉列表。
- **调用方不可改路由**：三个角色工具的入参只有 `description` / `prompt` / `name`（`additionalProperties: false`），不接受模型参数，避免主会话在派活时绕过面板配置。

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
