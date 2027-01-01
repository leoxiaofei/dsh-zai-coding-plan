# 智谱 Coding Plan（DSH 插件）

在 DeepSeek Harness（DSH）中使用 **智谱 GLM Coding Plan**：支持配置多个账号，按每周额度重置时间自动规划优先使用哪个账号，并在选中本插件的模型时，在模型选择器旁显示一个可点击的额度图标。

当前插件面向 DSH 0.4 系列开发（`engines.dsh: ^0.4.0-rc.1`，已在 `0.4.0-rc.2` 验证），参考了已安装的 `dsh-opencode-go` 的额度触发器、设置页与多账号交互方式，但调度与额度查询逻辑针对智谱 Coding Plan 单独实现。0.3 及更早版本不再支持。

## 功能

- **模型接入**：注册 `zai-coding-plan` 模型提供方，内置 `GLM-5.4`、`GLM-5.3`、`GLM-5.3-Flash`，支持 `low` / `high` / `max` 思考强度；模型目录可在设置中增删和编辑。
- **多账号池**：最多 20 个账号；账号元数据保存在本插件配置中，API Key 保存在 DSH 凭据库（`ctx.credentials`）中，不写入插件配置。
- **额度查询**：通过智谱官方 `GET /api/monitor/usage/quota/limit` 查询 5 小时、每周以及工具月额度；兼容 `TOKENS_LIMIT`、`CREDIT_LIMIT`、对象或数组形式的 `data`，以及数字或数字字符串。界面会根据额度项类型显示 **V2（Token 制）** 或 **V3（积分制）**。
- **按每周额度重置时间调度**：
  1. 排除停用、未配置 Key、限流冷却以及 5 小时或每周额度已用尽的账号；
  2. 被手动设为「临时优先」的可用账号在 30 分钟内优先于自动排序；
  3. 其余可用账号按「每周额度重置时间」从早到晚排序：每周额度越早重置的账号越优先；若每周重置时间相同，再按剩余额度更高、配置顺序靠前选择；
  4. 调用模型时按最新规划执行；遇到 HTTP 401/403/408/429/5xx 等服务端明确返回的失败且尚未输出内容时，自动切换下一个可用账号；
  5. 所有账号都显示额度用尽时，只尝试最近将要刷新的那个账号一次，不会无意义地轮询全部账号。
- **额度图标**：选中「智谱 Coding Plan」的模型后，在聊天输入区模型选择器旁显示双环额度徽标（外环 5 小时、内环每周，已用比例）。
- **点击即看详情**：单击徽标打开浮层，可查看当前优先账号的套餐等级、5 小时 / 每周 / 工具月额度的已用与剩余比例、重置时间及倒计时、全部账号的调度顺序与状态；点击任意账号可查看它的额度详情。只有一个账号时，浮层只显示额度详情，隐藏「账号调度顺序」及优先状态字样。
- **设置页管理账号**：在 **设置 → 智谱 Coding Plan** 中添加、编辑、更换 Key、启停、删除账号；额度浮层只负责额度查看与调度，其「账号调度顺序」列表提供「临时优先 / 取消优先」按钮。
- **其他设置**：国内 BigModel / 海外 Z.ai 服务区域切换、额度自动刷新间隔（30 秒 / 1 分钟 / 2 分钟 / 5 分钟，默认 1 分钟）。
- **可配置图片预算**：默认单次请求最多 20 张图片、原始总大小 20 MB，可在 **设置 → 请求策略** 调整为 1–50 张、1–100 MB。超出时通过 DSH 的 `IMAGE_OFFLOAD_REQUIRED` 协议自动省略最早图片并重试，不再直接报错中断对话。
- **按需账号预热（默认关闭）**：仅在已启用账号的 5 小时额度重置时间未知、且不是额度查询通讯错误时，才发送最多 1 token 的最小预热请求，让额度接口能够返回重置时间；不会定时或重复发送。
- **模型目录编辑**：在 **设置 → 智谱 Coding Plan → 模型目录** 中添加、编辑、删除模型，可修改上下文窗口、最大输出 Token、描述和输入类型（文本 / 图片）。GLM-5.4 默认按原生 1M 上下文配置，不再是 512K。

## 安装

本仓库本身就是一个 DSH 插件 bundle，已发布到 npm（`dsh-zai-coding-plan`）。安装方式：

1. **npm（推荐）**：在 DSH 的 **插件 → 添加插件** 中填写 `dsh-zai-coding-plan`，或执行 `dsh plugin --profile <profile> add dsh-zai-coding-plan`。
2. **GitHub**：填写 `github:leoxiaofei/dsh-zai-coding-plan`（或执行 `dsh plugin --profile <profile> add github:leoxiaofei/dsh-zai-coding-plan`）。本地开发时也可直接添加本目录。
3. 安装完成后，客户端模块会通过 HMR 或下次刷新页面向模型选择器注册模型提供方。
4. 打开 **设置 → 智谱 Coding Plan**，点击「添加账号」，填写账号名称和 Coding Plan API Key。
5. 回到对话，在模型选择器的 **智谱 Coding Plan** 分组中选择 `GLM-5.4`、`GLM-5.3` 或 `GLM-5.3-Flash`。模型选择器左侧会出现额度徽标。

> 首次安装新的宿主端插件通常需要重建 profile；插件管理器调用 `install_bundle` 后若提示 `applied` 即已生效。若当前客户端未热重载到新模型，刷新页面或重新打开 Window 即可。

## 配置与账号管理

### 图形界面

- **设置 → 智谱 Coding Plan**：通用设置、账号管理和调度规则。
- **聊天输入区的额度徽标**：点击打开额度浮层，查看额度详情、账号调度顺序，或设置临时优先。
- 添加账号时会校验名称与 API Key（至少为非空 ASCII 可见字符；不要带 `Bearer ` 前缀），然后调用 `ctx.credentials.set()` 保存 Key，再通过 `ctx.configEditor.edit()` 把账号元数据写入本插件配置。
- 更换 Key 时先写入新 Key，配置写入失败会恢复旧 Key；删除账号时先移除配置，再清理凭据并丢弃该账号的额度缓存。

### 配置文件字段

插件配置字段都是隐藏的 volatile 字段，正常使用不需要手改 `cordis.patch.yml`。如需部署时预置，可以在配置中写：

```yaml
- id: zai-coding-plan
  name: dsh-zai-coding-plan
  config:
    region: cn            # cn | global
    refreshSeconds: 60    # 15–3600 秒
    accounts:
      - id: "0123456789abcdef0123456789abcdef"
        name: "主力号"
        credentialRef: "DSH_ZAI_CODING_PLAN_0123456789ABCDEF0123456789ABCDEF"
        enabled: true
```

对应的 API Key 仍需通过 `ctx.credentials` 或界面写入凭据库，例如名为 `DSH_ZAI_CODING_PLAN_<32位大写ID>` 的凭据引用。

模型目录也是插件配置的一部分，默认值如下（可在界面中修改）：

```yaml
models:
  - id: glm-5.4
    name: GLM-5.4
    description: Flagship model · native 1M context · image input
    contextWindow: 1000000
    maxTokens: 128000
    inputModalities: [text, image]
  - id: glm-5.3
    name: GLM-5.3
    contextWindow: 1000000
    maxTokens: 128000
    inputModalities: [text]
  - id: glm-5.3-flash
    name: GLM-5.3-Flash
    contextWindow: 1000000
    maxTokens: 128000
    inputModalities: [text, image]
```

修改模型后 Host 会发出 `llm/models-updated`，已打开的模型选择器会刷新目录。模型 ID 必须与智谱接口一致；上下文窗口和最大输出 Token 会参与 DSH 的请求预算计算。

模型目录的默认输入类型参考 ZCode 的内置规则，而不是额度 API（额度与订阅接口都不返回输入模态）：GLM-5.4 与 GLM-5.3-Flash 默认包含「图片」，GLM-5.3 仅「文本」。旧版本保存的模型目录在首次读取时会把已知多模态模型的单一 `text` 迁移为上述默认值；之后你在界面的修改会原样保存（目录版本 `modelCatalogVersion: 2`）。

### 模型编辑校验

- 上下文窗口与最大输出 Token 必须是**正整数**（DSH 允许任意正的安全整数；表单 `min=1, step=1`，不再强制 1024 的倍数）。
- 最大输出 Token 必须严格小于上下文窗口。
- 模型 ID：1–120 个字符，以字母或数字开头，只允许字母、数字及 `. _ : / -`；创建后不可修改，至少保留 1 个、最多 50 个模型。
- 显示名称：1–80 个字符；描述：0–300 个字符；输入类型可配置「文本」（必选）与「图片」。
- 其他配置范围：账号名称 1–60 个字符；账号最多 20 个；额度自动刷新间隔 15–3600 秒；临时优先命令时长 5–240 分钟（界面固定 30 分钟）；单次请求图片数 1–50（默认 20）；图片总大小 1–100 MB（默认 20）。

## 额度与调度细节

### 额度接口

- 国内：`GET https://open.bigmodel.cn/api/monitor/usage/quota/limit`
- 海外：`GET https://api.z.ai/api/monitor/usage/quota/limit`
- 鉴权：`Authorization: <完整 API Key>`，**不加** `Bearer` 前缀（这是监控接口与模型补全接口的区别）。
- 仅展示接口返回且能识别的额度项：
  - `TOKENS_LIMIT` 或 `CREDIT_LIMIT` + `unit=3, number=5` → 5 小时额度；
  - `TOKENS_LIMIT` 或 `CREDIT_LIMIT` + `unit=6, number=1` → 每周额度；
  - `TIME_LIMIT` + `unit=5, number=1` → 工具月额度；
  - 其他窗口不猜测，直接隐藏。
- 已用比例优先取 `percentage`；缺失时依次用 `currentValue / usage`、`currentValue / (currentValue + remaining)`、`(1 - remaining / usage)` 计算。`nextResetTime` 同时兼容秒和毫秒时间戳。
- 额度接口不直接返回套餐版本；插件按额度项类型推断：`CREDIT_LIMIT` → **V3 积分制**，`TOKENS_LIMIT` → **V2 Token 制**，两者同时出现时优先判定为 V3。
- 某个账号查询失败不会影响其他账号；失败时保留上次成功快照，并在界面上标为「可能已过期」。从未成功过的账号仍会被视为可尝试（排在已确认可用的账号之后）。

### 手动调度

- 在额度浮层的「账号调度顺序」列表中，对状态为「可调度」或「等待额度数据」的账号点击 **临时优先**，可让它在接下来 30 分钟内优先于自动排序；按钮会变为「取消优先」。
- 手动优先只保存在内存中，重启 DSH 后清除；到期后自动恢复按每周额度重置时间调度。停用或删除账号也会清除其手动优先。
- 手动优先不会绕过额度耗尽、限流冷却或未配置 Key 的保护；不可用账号上的按钮会被禁用。

### 自动刷新与重置

- `readState()` 和每次模型调用前都会按需刷新额度：达到刷新间隔、额度被标记为需要刷新、或某个已记录的 `nextResetTime` 越过后，会重新查询。
- 模型调用成功后会把额度标记为待刷新；遇到 429 或额度耗尽时，会按重置时间或 `Retry-After` 设置账号冷却。
- 客户端在额度徽标或设置页可见时每 15 秒读取一次状态（页面隐藏时暂停），并可在浮层或设置页手动点击「刷新额度」。

### 图片预算与图片省略

- 图片预算属于本插件配置：`maxRequestImages`（1–50，默认 20）与 `maxRequestImageMegabytes`（1–100，默认 20），可在 **设置 → 请求策略** 修改。DSH 自带的 `@deepseek-ai/dsh-attachment-local` 配置只控制单条上传消息的接收上限（默认 20 张 / 200 MiB），不能替代这里的整次请求预算。
- 预算按 DSH 规范化后的图片版本字节数以及图片出现次数计算（重复引用也计数；已标记 `offloaded` 的历史图片不再计数）。超过预算时返回 `IMAGE_OFFLOAD_REQUIRED` 与需要省略的最早图片数量，由 DSH 内置的 `dsh-compaction-image-offload` 标记最早的图片、重试请求；该次失败不会发送到智谱，因此不消耗模型 token。
- 被省略的历史图片会以占位文本保留在对话中；DSH 不会自动恢复它们，后续可以通过附件路径重新引用。

### 按需账号预热

- 配置字段只有 `warmupEnabled`（默认 `false`）；界面位于 **设置 → 请求策略**。
- 只有以下条件全部满足时才排队发送预热：
  1. 账号已启用、已配置 Key，且可调度（不是停用、未配置、冷却中或额度耗尽）；
  2. 额度查询最近一次成功返回的快照存在，但 5 小时窗口的 `resetAt` 未知或已过期（缺失、空值、非正数或已过当前时间）；
  3. 该账号没有额度查询通讯错误（`quota.error` 为空）；
  4. 该账号没有「正在等待额度反映」的标记（见下）。
- **处理额度刷新不及时**：真实模型调用成功或预热成功后，账号会进入 `awaitingReset` 状态，同时立即强制刷新一次额度。在后续额度快照给出有效且未来的 5 小时 `resetAt` 之前，不会再为这个账号发送预热请求，因此不会因为旧快照重复消耗 token。刷新结果显示 `resetAt` 后标记才会清除；之后重置时间再次变为未知时，才允许再次预热。
- 预热请求使用已配置的最快常用模型 `glm-5.3-flash`（不存在则选第一个文本模型），提示词为 `ping`、`reasoning_effort` 为 `low`、`max_tokens` 为 1，直接调用非流式 Chat Completions 接口。
- 检查触发点只有两个：加载/刷新插件状态（例如 15 秒状态轮询）后，以及真实模型调用成功后；不会额外设置定时器。没有满足条件的账号时不会发送任何模型请求。
- 预热结果会显示在设置页「最近预热」中；失败会记录到正常的账号错误/冷却处理，不会影响当前回复。

### 模型调用

- 使用 OpenAI 兼容的 Chat Completions 接口：
  - 国内：`https://open.bigmodel.cn/api/coding/paas/v4/chat/completions`
  - 海外：`https://api.z.ai/api/coding/paas/v4/chat/completions`
- 请求头 `Authorization: Bearer <API Key>`，并调用 DSH 的 `attributionHeaders()` 附加产品标识 User-Agent。
- 请求始终发送 `thinking: { type: "enabled", clear_thinking: false }` 与 `reasoning_effort`（GLM-5.3 系列及更新模型不支持关闭思考）。历史 assistant 的 reasoning 块会作为 `reasoning_content` 回传，以支持保留式思考。
- 工具调用按 OpenAI 流式 `tool_calls` 增量转换为 DSH 的 `tool-call-delta` 与 `block-end`。
- 失败恢复：
  - 额度缓存显示账号已用尽时，调度阶段直接跳过它，从下一个可用账号发起请求；
  - 尚未收到任何响应内容前，HTTP 401/402/403/408/429/500/502/503/504 会切换下一个候选账号；HTTP 2xx 的 SSE 流内错误（或 JSON 错误响应）如果类别是额度不足 / 限流 / 鉴权 / 服务端错误，也会在尚无内容输出时切换下一个候选账号；
  - 切换只更换本次模型请求使用的账号与 API Key；DSH 会话、上下文与消息历史保持不变。某个后续账号成功时，本次流对 DSH 来说仍然是一次正常的模型调用，不会向会话写入失败消息；
  - 400/404/422 等请求格式或上下文错误不切换账号，直接将会话错误返回；
  - 网络层 `fetch` 异常（无法确认请求是否已送达）不会自动跨账号重发，避免重复计费；
  - 输出已经开始后的错误不会跨账号重试，直接以 DSH 的 terminal `finish` 错误结束本次尝试（会话本身仍保留，可重试或继续）；由 DSH 重试层按策略处理；
  - 如果所有候选账号都失败，会返回包含最后错误和已尝试账号数的终止错误，同样不会删除会话。

## 内置模型

| 模型 ID | 名称 | DSH 上下文窗口 | 最大输出 | 默认输入类型 | 思考强度 |
|---|---|---:|---:|---|---|
| `glm-5.4` | GLM-5.4 | 1,000,000（原生 1M，可在模型目录中修改） | 128,000 | 文本、图片 | low / high / max |
| `glm-5.3` | GLM-5.3 | 1,000,000 | 128,000 | 文本 | low / high / max |
| `glm-5.3-flash` | GLM-5.3-Flash | 1,000,000 | 128,000 | 文本、图片 | low / high / max |

## 限制与注意事项

- **官方工具范围**：据智谱官方文档，GLM Coding Plan 仅限在指定工具与产品环境中使用；DSH 不在该列表内。使用本插件前请自行确认你的订阅权益、所在地区与平台规则。本插件不会伪造其他客户端身份，模型请求使用 DSH 自身的 User-Agent。
- **账号类型**：当前按个人版 Coding Plan 的常见额度接口实现；团队版 Key 可能需要额外交互或请求头，未在本次开发中验证。
- **输入模态**：当前 DSH 0.4 的模型输入类型只有 `text` 与 `image`，消息体只向模型适配器传递图片附件，因此本插件只提供并转发这两种类型。GLM-5.4 / GLM-5.3-Flash 默认启用图片；用户消息中的图片会以 base64 `image_url` 形式发送（默认单次最多 20 张、原始总大小 20 MB，可在设置中调整；单张按最长边 2048 / 4 MB 目标缩放）。工具结果中的图片仍按占位文本处理。
- **视频 / PDF（上游支持、当前未透传）**：智谱官方文档与 ZCode 内置模型规则显示 GLM-5.4、GLM-5.3-Flash 还支持视频与 PDF，但 DSH 0.4 会把上传的非图片文件投影为文件引用文本，不会把 PDF/视频字节交给适配器，所以本插件不会把「视频 / PDF」显示为可用输入类型，也不能通过 DSH 上传发送它们。ZCode 在 Coding Plan 的 Anthropic Messages 通道用 `video`（`source.type=base64`）和 `document` 块，在 OpenAI 兼容通道用 `video_url`、`image_url` 和 `file`（`file_data` 为 `data:application/pdf;base64,...`）发送；本插件的 OpenAI 兼容请求目前只使用 `image_url`。
- **图标来源**：`icon.svg` 与设置导航图标使用 ZCode 的 Z.ai 应用/提供方标志（来自 `zai-org/ZCode` 仓库，Apache-2.0，详见 `THIRD_PARTY_NOTICES.md`）。
- **模型目录**：默认内置目录不调用远端模型列表接口；智谱发布新模型时可在 **设置 → 模型目录** 中手动添加，或更新插件后恢复默认值。
- **未使用真实 Key 进行端到端请求验证**：当前工作区没有可用的智谱 Coding Plan Key，因此额度与模型请求是通过单元测试（模拟 HTTP / SSE）和 DSH 实际安装、注册、客户端界面验证的；真实账号的额度返回和模型输出需由你在安装后填入 Key 验证。
- **凭据保护**：API Key 存储在本机 DSH 凭据库中（与 DSH 其他 provider 相同），请勿在共享电脑或共享 profile 中使用。

## 开发

```powershell
npm test        # node:test：额度解析、调度、SSE/工具调用转换、故障转移、命令校验
npm run check   # 语法、bundle 清单、图标、locale、所有翻译键检查

# Host 端真实 Cordis Context 冒烟测试（使用 DSH 的 Electron 运行时解析 app.asar 内的包）
$env:ELECTRON_RUN_AS_NODE = '1'
& $env:DSH_NODE_EXECUTABLE scripts/host-smoke.mjs
```

插件没有 npm 运行时依赖。`index.js` 会从当前 DSH 安装（`DSH_INSTALL_DIR`、`process.resourcesPath/app.asar/dsh` 等锚点）动态加载 `@deepseek-ai/schemastery`、`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-typert-protocol` 与 `@deepseek-ai/dsh-credentials`，因此在工作区以本地 junction 安装时也能正确共享 Host 的 Cordis/LLM 模块实例。`scripts/host-smoke.mjs` 用真实 Cordis Context 与内存凭据/配置编辑器/额度响应验证了模型注册、额度刷新、按每周重置时间排序、流式调用、账号增删改、启停、区域切换与凭据清理。

### 文件结构

- `index.js`：DSH Host 插件入口（adapter、额度存储、账号命令、Remote 服务注册）。
- `client.js`：Web Client 入口（额度徽标、浮层、设置页）；通过 `window.__ModuleLoader__.load` 注册，无额外构建步骤。
- `lib/models.js`：端点、模型目录与常量。
- `lib/quota.js`：智谱额度响应解析与 HTTP 查询。
- `lib/quota-store.js`：额度缓存、并发去重、错误隔离、重置感知刷新。
- `lib/scheduler.js`：按每周额度重置时间规划与候选账号排序。
- `lib/image-budget.js`：按 DSH `IMAGE_OFFLOAD_REQUIRED` 协议计算请求图片预算与最早图片省略数量。
- `lib/wire.js`：DSH ↔ OpenAI Chat Completions 消息与流式 chunk 转换。
- `lib/engine.js`：多账号模型调用、故障转移、按需账号预热。
- `test/`：不依赖 DSH 的纯逻辑单元测试。
- `scripts/host-smoke.mjs`：Host 插件装配与账号生命周期的 Cordis 冒烟测试。
- `THIRD_PARTY_NOTICES.md` / `third_party/`：ZCode 图标来源与 Apache-2.0 许可文本。

## 许可证

[MIT](./LICENSE)
