window.__ModuleLoader__.load({
  id: 'dsh-zai-coding-plan',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState, useSyncExternalStore, useLayoutEffect, useCallback, useId } = React

    const PACKAGE_NAME = 'dsh-zai-coding-plan'
    const PROVIDER_ID = 'zai-coding-plan'
    const NS = 'settings.zai-coding-plan'
    const SETTINGS_SECTION_ID = 'zai-coding-plan'
    const REMOTE_NAMESPACE = 'zaiCodingPlan'
    const STYLE_ID = 'dsh-zai-coding-plan-style'
    const KNOWN_MODEL_INPUT_MODALITIES = Object.freeze({
      'glm-5.4': Object.freeze(['text', 'image']),
      'glm-5.3': Object.freeze(['text']),
      'glm-5.3-flash': Object.freeze(['text', 'image']),
    })

    function defaultInputModalitiesFor(id) {
      const key = String(id ?? '').trim().toLowerCase()
      return [...(KNOWN_MODEL_INPUT_MODALITIES[key] ?? ['text'])]
    }

    const zh = {
      settingsNav: '智谱 Coding Plan',
      title: '智谱 Coding Plan',
      shortTitle: '智谱 Coding Plan',
      quotaTitle: '智谱 Coding Plan 额度',
      settingsIntro: '管理多个智谱 GLM Coding Plan 账号。插件会定时查询各账号额度，并自动优先使用最近将要刷新的可用账号。',
      loading: '正在读取账号与额度…',
      loadingShort: '额度…',
      loadFailed: '无法读取智谱 Coding Plan 状态',
      loadFailedShort: '额度不可用',
      retry: '重试',
      refresh: '刷新额度',
      refreshing: '刷新中…',
      addAccount: '添加账号',
      addFirstAccount: '添加第一个账号',
      accountName: '账号名称',
      accountNamePlaceholder: '例如：主力号、备用号',
      apiKey: 'API Key',
      apiKeyPlaceholder: '粘贴 Coding Plan API Key',
      apiKeyEditHint: 'API Key 留空则保持不变。',
      apiKeyHint: 'API Key 仅保存在本机 DSH 凭据库中，不会写入插件配置。',
      showKey: '显示',
      hideKey: '隐藏',
      save: '保存',
      saving: '保存中…',
      cancel: '取消',
      edit: '编辑',
      delete: '删除',
      confirmDelete: '确认删除',
      deleteHint: '删除账号「{name}」？对应的 API Key 也会一并清除。',
      toggleAccount: '切换账号 {name}',
      enabled: '已启用',
      disabled: '已停用',
      noAccounts: '还没有智谱 Coding Plan 账号',
      noAccountsHint: '添加至少一个 Coding Plan 账号和 API Key 后，即可使用所选模型。',
      actionFailed: '操作失败，请重试',
      generalSettings: '通用设置',
      region: '服务区域',
      regionCN: '国内 · BigModel',
      regionGlobal: '海外 · Z.ai',
      regionHint: '决定模型调用与额度查询使用的官方端点。',
      refreshInterval: '额度自动刷新间隔',
      refreshHint: '插件按这个间隔查询额度；到达额度重置时间后会立即重新查询。',
      refreshIntervalOption: '{seconds} 秒',
      requestStrategyHeading: '请求策略',
      requestImageLimit: '单次请求最多图片数',
      requestImageSizeLimit: '图片总大小上限（MB）',
      requestImageHint: '超出图片预算时，会自动省略最早的图片并重试，不会直接中断对话。',
      warmupEnable: '启用账号预热',
      warmupThreshold: '当前账号剩余额度不高于（%）',
      warmupCooldown: '同一账号预热间隔（分钟）',
      warmupHint: '仅在真实模型调用成功后、判定当前账号接近或达到额度上限时，才向下一个可用账号发送最多 1 token 的最小请求；不会在启动、刷新或空闲时发送。',
      warmupLast: '最近预热：{name} · {result} · {time}',
      warmupLastSuccess: '成功',
      warmupLastFailure: '失败',
      schedulesHeading: '调度规则',
      schedulesRule1: '过滤已停用、未配置 Key、限流冷却或额度已用尽的账号；',
      schedulesRule2: '可用账号按「每周额度重置时间」从早到晚排序：每周额度越早重置的账号越优先；若重置时间相同，再按剩余额度更高、配置顺序靠前选择；',
      schedulesRule3: '请求遇到限流、鉴权失败或服务端错误时，自动切换到下一个可用账号。每次模型调用都会按最新额度重新规划。',
      schedulesRule4: '在额度浮层的「账号调度顺序」列表点「临时优先」，可让某个可用账号在未来 30 分钟内优先于自动排序。',
      schedulesNote: '如果所有账号都显示额度用尽，插件会尝试最近将要刷新的一个账号；不会在多个账号之间无意义地反复重试。',
      readOnlyHint: '当前环境没有可用的配置编辑器或凭据服务，账号设置无法保存。',
      modelsHeading: '模型目录',
      modelCount: '模型 {count}/{max}',
      addModel: '添加模型',
      editModel: '编辑模型',
      modelId: '模型 ID',
      modelName: '显示名称',
      modelDescription: '描述（可选）',
      contextWindow: '上下文窗口（Token）',
      maxOutputTokens: '最大输出 Token',
      contextWindowInvalid: '上下文窗口必须是正整数',
      maxOutputTokensInvalid: '最大输出 Token 必须是正整数',
      maxOutputExceedsContext: '最大输出 Token 必须小于上下文窗口',
      inputTypes: '输入类型',
      inputText: '文本',
      inputImage: '图片',
      imageInputHint: '单张图片最大 4 MB，最长边 2048。',
      upstreamMediaHint: '当前 DSH 仅传递文本和图片，视频 / PDF 暂不可用。',
      modelIdEditHint: '模型 ID 创建后不可修改；如需更改，请删除后重新添加。',
      lastModelDeleteHint: '至少保留一个模型',
      confirmDeleteModel: '确认删除模型「{name}」？',
      deleteModel: '删除模型',
      accountsHeading: '账号',
      accountsCount: '账号 {count}/{max}',
      priorityShort: '优先',
      priorityLabel: '当前优先使用',
      manualPriority: '手动优先',
      manualPriorityRemaining: '手动优先 · {duration}',
      priorityPin: '临时优先',
      priorityClear: '取消优先',
      priorityTitle: '接下来 30 分钟优先使用这个账号',
      priorityUnavailable: '只有当前可调度的账号才能设为临时优先',
      manualPriorityNote: '手动优先只保存在内存中，重启 DSH 后会清除；到期后自动恢复按每周额度重置时间调度。',
      exhaustedBanner: '当前没有可用额度的账号，将在最近的刷新时间后自动恢复。',
      coolingBanner: '账号正在冷却中（限流或鉴权失败），请稍后重试；如果持续失败，请检查 API Key。',
      noAvailableBanner: '当前没有可调度的账号：请启用账号并填写 API Key，或等待额度刷新。',
      noQuotaData: '还没有额度数据',
      staleQuota: '额度可能已过期：{message}',
      quotaErrorTitle: '额度查询失败',
      keyMissing: '未配置 API Key',
      fiveHour: '5 小时额度',
      weekly: '每周额度',
      tools: '工具月额度',
      fiveHourShort: '5h',
      weekShort: '周',
      used: '已用',
      remaining: '剩余',
      resetsAt: '重置于',
      resetUnknown: '重置时间未知',
      now: '即将重置',
      planLabel: '{level} 套餐',
      planUnknown: '套餐未知',
      planV2: 'V2 Token 制',
      planV3: 'V3 积分制',
      statusReady: '可调度',
      statusUnknown: '等待额度数据',
      statusUnknownError: '额度查询失败，仍可尝试',
      statusCooldown: '限流冷却 · {duration} 后重试',
      statusExhausted: '额度用尽 · {duration} 后刷新',
      statusExhaustedUnknown: '额度用尽 · 等待刷新',
      statusUnconfigured: '未配置 API Key',
      statusDisabled: '已停用',
      preferred: '优先使用',
      accountOrder: '账号调度顺序',
      accountOrderHint: '点击查看详情',
      lastRefreshTime: '更新于 {time}',
      autoRefreshHint: '每 {seconds} 秒自动刷新',
      lastUsed: '上次调用：{name} · {result}',
      lastUsedSuccess: '成功',
      lastUsedFailed: '失败',
      quotaSource: '数据来自智谱额度接口',
      close: '关闭',
      setupHint: '请前往「设置 → 智谱 Coding Plan」添加账号和 API Key。',
      setupShort: '添加账号',
      triggerExhausted: '额度已用尽',
      triggerCooling: '账号冷却中',
      triggerNoKey: '配置账号',
      triggerStaleShort: '额度待更新',
      triggerAria: '智谱 Coding Plan 额度：5 小时已用 {session}%，每周已用 {weekly}%，优先账号 {name}。点击查看详情。',
      triggerAriaStatus: '智谱 Coding Plan 额度：{status}。点击查看详情。',
      durationDaysHours: '{days}天 {hours}小时',
      toolsRemaining: '剩余 {remaining} / {limit}',
      noToolsWindow: '此账号未返回工具额度',
      accountQuotaAria: '{name} 的额度',
      viewQuotaFor: '查看 {name} 的额度',
      maxAccountsReached: '已达到账号数量上限',
      busy: '请稍候，上一个操作尚未完成',
      saved: '已保存',
    }

    const en = {
      settingsNav: 'Zhipu Coding Plan',
      title: 'Zhipu Coding Plan',
      shortTitle: 'Zhipu Coding Plan',
      quotaTitle: 'Zhipu Coding Plan quota',
      settingsIntro: 'Manage multiple Zhipu GLM Coding Plan accounts. The plugin checks each account’s quota and automatically prefers the available account whose quota resets soonest.',
      loading: 'Reading accounts and quota…',
      loadingShort: 'Quota…',
      loadFailed: 'Could not read Zhipu Coding Plan state',
      loadFailedShort: 'Quota unavailable',
      retry: 'Retry',
      refresh: 'Refresh quota',
      refreshing: 'Refreshing…',
      addAccount: 'Add account',
      addFirstAccount: 'Add first account',
      accountName: 'Account name',
      accountNamePlaceholder: 'e.g. Primary, Backup',
      apiKey: 'API key',
      apiKeyPlaceholder: 'Paste a Coding Plan API key',
      apiKeyEditHint: 'Leave the API key blank to keep it unchanged.',
      apiKeyHint: 'The API key is stored only in the local DSH credential store, never in plugin configuration.',
      showKey: 'Show',
      hideKey: 'Hide',
      save: 'Save',
      saving: 'Saving…',
      cancel: 'Cancel',
      edit: 'Edit',
      delete: 'Delete',
      confirmDelete: 'Delete account',
      deleteHint: 'Delete “{name}”? Its stored API key will be removed as well.',
      toggleAccount: 'Toggle account {name}',
      enabled: 'Enabled',
      disabled: 'Disabled',
      noAccounts: 'No Zhipu Coding Plan accounts yet',
      noAccountsHint: 'Add at least one Coding Plan account and API key to use the selected model.',
      actionFailed: 'The action failed. Try again.',
      generalSettings: 'General',
      region: 'Service region',
      regionCN: 'China · BigModel',
      regionGlobal: 'Global · Z.ai',
      regionHint: 'Selects the official endpoints used for model calls and quota lookup.',
      refreshInterval: 'Quota refresh interval',
      refreshHint: 'Quota is checked at this interval and immediately again after a quota reset time passes.',
      refreshIntervalOption: '{seconds} s',
      requestStrategyHeading: 'Request strategy',
      requestImageLimit: 'Max images per request',
      requestImageSizeLimit: 'Total image size limit (MB)',
      requestImageHint: 'When the image budget is exceeded, the oldest images are offloaded automatically and the request is retried instead of failing the conversation.',
      warmupEnable: 'Enable account warm-up',
      warmupThreshold: 'Warm up when remaining quota is at most (%)',
      warmupCooldown: 'Per-account warm-up cooldown (minutes)',
      warmupHint: 'Only after a real model call succeeds, when the active account is near or at its quota limit, a minimal request (at most 1 token) is sent to the next available account. Nothing is sent on startup, refresh, or idle.',
      warmupLast: 'Last warm-up: {name} · {result} · {time}',
      warmupLastSuccess: 'succeeded',
      warmupLastFailure: 'failed',
      schedulesHeading: 'Scheduling rules',
      schedulesRule1: 'Exclude disabled or keyless accounts, accounts in a rate-limit cooldown, and accounts whose 5-hour or weekly quota is exhausted.',
      schedulesRule2: 'Order available accounts by the earliest weekly quota reset deadline: the account whose weekly quota resets sooner goes first. Ties fall back to more remaining quota, then configured order.',
      schedulesRule3: 'Fail over to the next available account when a request hits a rate limit, authentication error, or server error. Each model call plans again from the latest quota.',
      schedulesRule4: 'Use "Prioritize" in the Account scheduling order list inside the quota popover to keep one schedulable account ahead of automatic ordering for 30 minutes.',
      schedulesNote: 'If every account reports exhausted quota, the plugin tries the one recovering soonest once; it does not loop through all accounts meaninglessly.',
      readOnlyHint: 'A configuration editor or credential service is unavailable, so account settings cannot be saved.',
      modelsHeading: 'Model catalog',
      modelCount: 'Models {count}/{max}',
      addModel: 'Add model',
      editModel: 'Edit model',
      modelId: 'Model ID',
      modelName: 'Display name',
      modelDescription: 'Description (optional)',
      contextWindow: 'Context window (tokens)',
      maxOutputTokens: 'Max output tokens',
      contextWindowInvalid: 'Context window must be a positive integer',
      maxOutputTokensInvalid: 'Max output tokens must be a positive integer',
      maxOutputExceedsContext: 'Max output tokens must be smaller than the context window',
      inputTypes: 'Input types',
      inputText: 'Text',
      inputImage: 'Image',
      imageInputHint: 'Up to 4 MB and 2048px on the longest edge per image.',
      upstreamMediaHint: 'DSH currently forwards only text and images; video and PDF are unavailable.',
      modelIdEditHint: 'The model ID cannot be changed after creation; delete and re-add it instead.',
      lastModelDeleteHint: 'Keep at least one model',
      confirmDeleteModel: 'Delete model "{name}"?',
      deleteModel: 'Delete model',
      accountsHeading: 'Accounts',
      accountsCount: 'Accounts {count}/{max}',
      priorityShort: 'Preferred',
      priorityLabel: 'Currently preferred',
      manualPriority: 'Manual priority',
      manualPriorityRemaining: 'Manual priority · {duration}',
      priorityPin: 'Prioritize',
      priorityClear: 'Clear priority',
      priorityTitle: 'Prefer this account for the next 30 minutes',
      priorityUnavailable: 'Only currently schedulable accounts can be prioritized',
      manualPriorityNote: 'Manual priority is kept in memory and clears when DSH restarts; automatic weekly-deadline scheduling resumes when it expires.',
      exhaustedBanner: 'No account currently has quota available. It will recover automatically after the nearest reset.',
      coolingBanner: 'Accounts are cooling down after a rate limit or authentication failure. Try again later, or check the API key if it persists.',
      noAvailableBanner: 'No schedulable account: enable an account and add its API key, or wait for quota to reset.',
      noQuotaData: 'No quota data yet',
      staleQuota: 'Quota may be stale: {message}',
      quotaErrorTitle: 'Quota lookup failed',
      keyMissing: 'API key missing',
      fiveHour: '5-hour quota',
      weekly: 'Weekly quota',
      tools: 'Monthly tool quota',
      fiveHourShort: '5h',
      weekShort: 'wk',
      used: 'used',
      remaining: 'Remaining',
      resetsAt: 'Resets',
      resetUnknown: 'Reset time unknown',
      now: 'soon',
      planLabel: '{level} plan',
      planUnknown: 'Unknown plan',
      planV2: 'V2 tokens',
      planV3: 'V3 credits',
      statusReady: 'Ready',
      statusUnknown: 'Waiting for quota data',
      statusUnknownError: 'Quota lookup failed; still eligible',
      statusCooldown: 'Rate-limit cooldown · retry in {duration}',
      statusExhausted: 'Quota exhausted · resets in {duration}',
      statusExhaustedUnknown: 'Quota exhausted · waiting for reset',
      statusUnconfigured: 'API key missing',
      statusDisabled: 'Disabled',
      preferred: 'Preferred',
      accountOrder: 'Account scheduling order',
      accountOrderHint: 'Click for details',
      lastRefreshTime: 'Updated {time}',
      autoRefreshHint: 'Auto refresh every {seconds} s',
      lastUsed: 'Last call: {name} · {result}',
      lastUsedSuccess: 'success',
      lastUsedFailed: 'failed',
      quotaSource: 'Data from the Zhipu quota API',
      close: 'Close',
      setupHint: 'Open Settings → Zhipu Coding Plan to add an account and API key.',
      setupShort: 'Add account',
      triggerExhausted: 'Quota exhausted',
      triggerCooling: 'Account cooling down',
      triggerNoKey: 'Set up account',
      triggerStaleShort: 'Quota stale',
      triggerAria: 'Zhipu Coding Plan quota: 5-hour quota {session}% used, weekly quota {weekly}% used, preferred account {name}. Click for details.',
      triggerAriaStatus: 'Zhipu Coding Plan quota: {status}. Click for details.',
      durationDaysHours: '{days}d {hours}h',
      toolsRemaining: '{remaining} remaining / {limit}',
      noToolsWindow: 'This account did not return a tool quota',
      accountQuotaAria: 'Quota for {name}',
      viewQuotaFor: 'View quota for {name}',
      maxAccountsReached: 'Account limit reached',
      busy: 'Please wait for the previous action to finish',
      saved: 'Saved',
    }

    const CSS = `
.zai-scope {
  --zai-text: var(--dsw-alias-label-primary, #f5f5f5);
  --zai-muted: var(--dsw-alias-label-secondary, #a2a4a6);
  --zai-bg: var(--dsw-alias-bg-layer-1, #212123);
  --zai-pop: var(--dsw-alias-bg-overlay, #262628);
  --zai-bg2: var(--dsw-alias-bg-layer-2, #292929);
  --zai-base: var(--dsw-alias-bg-base, #141414);
  --zai-border: var(--dsw-alias-border-l1, #3c3c3d);
  --zai-border-strong: var(--dsw-alias-border-l2, #5b5d61);
  --zai-accent: var(--dsw-alias-brand-primary, #7aaaff);
  --zai-success: var(--dsw-alias-state-success-primary, #4ed17e);
  --zai-warn: var(--dsw-alias-state-warn-primary, #f7ad31);
  --zai-danger: var(--dsw-alias-state-error-primary, #f87171);
  --zai-focus: var(--dsw-alias-brand-primary, #7aaaff);
  --zai-shadow: 0 16px 44px color-mix(in srgb, var(--zai-base) 55%, transparent);
  color: var(--zai-text);
  font-family: inherit;
}
.zai-scope *, .zai-scope *::before, .zai-scope *::after { box-sizing: border-box; }
.zai-scope button, .zai-scope input, .zai-scope select { font-family: inherit; }
.zai-pill { position: relative; display: inline-flex; align-items: center; min-width: 0; color: var(--zai-text); }
.zai-trigger {
  display: inline-flex; align-items: center; gap: 7px; height: 30px; max-width: 272px; min-width: 0;
  padding: 0 10px; border: 1px solid var(--zai-border); border-radius: 8px;
  background: color-mix(in srgb, var(--zai-bg) 62%, transparent); color: var(--zai-text);
  font-size: 12.5px; line-height: 1; white-space: nowrap; cursor: pointer;
  transition: background .15s ease, border-color .15s ease;
}
.zai-trigger:hover, .zai-trigger[data-open="true"] { background: var(--zai-bg2); border-color: var(--zai-border-strong); }
.zai-trigger:focus-visible { outline: 2px solid var(--zai-focus); outline-offset: 2px; }
.zai-trigger[data-muted="true"] { color: var(--zai-muted); }
.zai-trigger-icon { display: inline-grid; place-items: center; flex: none; width: 18px; height: 18px; }
.zai-trigger-pct { overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.zai-trigger-account { min-width: 0; max-width: 112px; overflow: hidden; text-overflow: ellipsis; color: var(--zai-muted); }
.zai-trigger-warn { display: inline-grid; place-items: center; flex: none; width: 14px; height: 14px; border-radius: 50%; background: color-mix(in srgb, var(--zai-warn) 22%, transparent); color: var(--zai-warn); font-size: 10px; font-weight: 700; line-height: 1; }
.zai-glyph { display: block; overflow: visible; }
.zai-glyph circle { fill: none; stroke-linecap: round; }
.zai-glyph-track { stroke: currentColor; opacity: .2; }
.zai-glyph-session { stroke: var(--zai-accent); }
.zai-glyph-session[data-tone="warn"] { stroke: var(--zai-warn); }
.zai-glyph-session[data-tone="danger"] { stroke: var(--zai-danger); }
.zai-glyph-weekly { stroke: var(--zai-success); }
.zai-glyph-weekly[data-tone="warn"] { stroke: var(--zai-warn); }
.zai-glyph-weekly[data-tone="danger"] { stroke: var(--zai-danger); }
.zai-glyph-dot { fill: var(--zai-muted); opacity: .55; }

.zai-panel {
  position: fixed; z-index: 1000; display: flex; flex-direction: column; overflow: hidden;
  border: 1px solid var(--zai-border-strong); border-radius: 14px;
  background: var(--zai-pop); color: var(--zai-text); box-shadow: var(--zai-shadow);
  font-size: 12.5px; line-height: 1.45; outline: none;
}
.zai-panel:focus-visible { outline: 2px solid var(--zai-focus); outline-offset: 2px; }
.zai-panel-head { display: flex; align-items: center; gap: 8px; flex: none; min-height: 48px; padding: 12px 12px 8px 16px; }
.zai-panel-title { display: flex; align-items: center; gap: 7px; min-width: 0; margin-right: auto; font-size: 14px; font-weight: 600; }
.zai-panel-title span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.zai-icon-btn {
  display: inline-grid; place-items: center; flex: none; width: 28px; height: 28px; padding: 0;
  border: 0; border-radius: 7px; background: transparent; color: var(--zai-muted); cursor: pointer;
}
.zai-icon-btn:hover:not(:disabled) { background: var(--zai-bg2); color: var(--zai-text); }
.zai-icon-btn:focus-visible { outline: 2px solid var(--zai-focus); outline-offset: -2px; }
.zai-icon-btn:disabled { opacity: .55; cursor: default; }
.zai-spin { animation: zai-spin 1s linear infinite; }
@keyframes zai-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .zai-spin { animation: none; } .zai-trigger { transition: none; } }
.zai-panel-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 10px 16px 14px; scrollbar-width: thin; }
.zai-panel-footer { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; padding: 9px 16px 11px; border-top: 1px solid var(--zai-border); color: var(--zai-muted); font-size: 11.5px; }
.zai-panel-footer .zai-foot-spacer { flex: 1; }

.zai-chip { display: inline-flex; align-items: center; gap: 4px; flex: none; max-width: 100%; padding: 1px 6px; border-radius: 5px; background: color-mix(in srgb, var(--zai-accent) 15%, transparent); color: var(--zai-accent); font-size: 11px; line-height: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.zai-chip[data-tone="muted"] { background: color-mix(in srgb, var(--zai-muted) 14%, transparent); color: var(--zai-muted); }
.zai-chip[data-tone="warn"] { background: color-mix(in srgb, var(--zai-warn) 16%, transparent); color: var(--zai-warn); }
.zai-chip[data-tone="danger"] { background: color-mix(in srgb, var(--zai-danger) 16%, transparent); color: var(--zai-danger); }
.zai-chip[data-tone="success"] { background: color-mix(in srgb, var(--zai-success) 15%, transparent); color: var(--zai-success); }

.zai-alert { display: flex; align-items: flex-start; gap: 8px; margin: 8px 0; padding: 9px 10px; border: 1px solid color-mix(in srgb, var(--zai-danger) 32%, var(--zai-border)); border-radius: 8px; background: color-mix(in srgb, var(--zai-danger) 8%, transparent); color: var(--zai-text); font-size: 12px; overflow-wrap: anywhere; }
.zai-alert[data-tone="warn"] { border-color: color-mix(in srgb, var(--zai-warn) 34%, var(--zai-border)); background: color-mix(in srgb, var(--zai-warn) 8%, transparent); }
.zai-alert strong { flex: none; font-weight: 600; }
.zai-alert span { min-width: 0; }
.zai-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 26px 10px 20px; text-align: center; color: var(--zai-muted); }
.zai-empty strong { color: var(--zai-text); font-size: 13px; font-weight: 600; }
.zai-empty p { margin: 0; max-width: 300px; line-height: 1.6; }
.zai-empty-icon { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 12px; background: var(--zai-bg2); color: var(--zai-muted); }

.zai-detail-card { margin-top: 2px; padding: 12px; border: 1px solid var(--zai-border); border-radius: 10px; background: color-mix(in srgb, var(--zai-bg) 78%, transparent); }
.zai-detail-head { display: flex; align-items: flex-start; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.zai-detail-name { display: flex; align-items: center; gap: 6px; min-width: 0; margin-right: auto; font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
.zai-detail-badges { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.zai-windows { display: flex; flex-direction: column; gap: 2px; }
.zai-window { padding: 8px 0; }
.zai-window + .zai-window { border-top: 1px solid color-mix(in srgb, var(--zai-border) 60%, transparent); }
.zai-window-head { display: flex; align-items: baseline; gap: 8px; }
.zai-window-label { margin-right: auto; color: var(--zai-muted); font-size: 12px; }
.zai-window-percent { flex: none; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.zai-window-percent small { color: var(--zai-muted); font-size: 10.5px; font-weight: 400; }
.zai-window-percent[data-tone="warn"] { color: var(--zai-warn); }
.zai-window-percent[data-tone="danger"] { color: var(--zai-danger); }
.zai-bar { display: block; width: 100%; height: 6px; margin: 6px 0 5px; overflow: hidden; border-radius: 99px; background: color-mix(in srgb, var(--zai-text) 12%, transparent); }
.zai-bar-fill { display: block; height: 100%; min-width: 0; border-radius: inherit; background: var(--zai-accent); transition: width .25s ease; }
.zai-bar-fill[data-tone="warn"] { background: var(--zai-warn); }
.zai-bar-fill[data-tone="danger"] { background: var(--zai-danger); }
.zai-window-foot { display: flex; align-items: baseline; justify-content: space-between; gap: 4px 10px; flex-wrap: wrap; color: var(--zai-muted); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.zai-window-details { margin-top: 4px; color: var(--zai-muted); font-size: 11px; line-height: 1.5; overflow-wrap: anywhere; }
.zai-detail-meta { margin: 6px 0 0; color: var(--zai-muted); font-size: 11.5px; line-height: 1.55; }
.zai-plan-line { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; margin: 0 0 8px; color: var(--zai-muted); font-size: 11.5px; }
.zai-plan-line strong { color: var(--zai-text); font-weight: 600; }
.zai-divider { height: 1px; margin: 10px 0 4px; background: var(--zai-border); opacity: .7; }
.zai-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin: 10px 0 6px; }
.zai-section-head strong { font-size: 12px; font-weight: 600; }
.zai-section-head small { color: var(--zai-muted); font-size: 11px; }

.zai-account-list { display: flex; flex-direction: column; gap: 5px; }
.zai-account-row { display: flex; align-items: center; gap: 4px; width: 100%; min-width: 0; padding: 4px 5px 4px 6px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--zai-text); }
.zai-account-row:hover { background: color-mix(in srgb, var(--zai-text) 5%, transparent); }
.zai-account-row[data-active="true"] { border-color: color-mix(in srgb, var(--zai-accent) 30%, transparent); background: color-mix(in srgb, var(--zai-accent) 8%, transparent); }
.zai-account-pick { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; padding: 3px 2px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.zai-account-pick:focus-visible { outline: 2px solid var(--zai-focus); outline-offset: -2px; }
.zai-row-priority { flex: none; padding: 0 6px; }
.zai-order { display: inline-grid; place-items: center; flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--zai-bg2); color: var(--zai-muted); font-size: 10.5px; font-variant-numeric: tabular-nums; }
.zai-account-row[data-active="true"] .zai-order { background: color-mix(in srgb, var(--zai-accent) 20%, transparent); color: var(--zai-accent); }
.zai-account-main { display: flex; align-items: center; min-width: 0; margin-right: auto; }
.zai-account-name { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 12px; font-weight: 600; }
.zai-account-name-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.zai-account-metrics { flex: none; color: var(--zai-muted); font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap; }

.zai-accounts { display: flex; flex-direction: column; gap: 8px; }
.zai-accounts-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.zai-accounts-top .zai-count { margin-right: auto; color: var(--zai-muted); font-size: 11.5px; }
.zai-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 28px; padding: 0 10px; border: 1px solid var(--zai-border-strong); border-radius: 7px; background: transparent; color: var(--zai-text); font-size: 12px; line-height: 1.2; cursor: pointer; white-space: nowrap; }
.zai-btn:hover:not(:disabled) { background: var(--zai-bg2); }
.zai-btn:focus-visible { outline: 2px solid var(--zai-focus); outline-offset: 1px; }
.zai-btn:disabled { opacity: .48; cursor: default; }
.zai-btn-primary { border-color: var(--zai-accent); background: var(--zai-accent); color: var(--zai-base); font-weight: 600; }
.zai-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--zai-accent) 86%, var(--zai-text)); }
.zai-btn-danger { border-color: color-mix(in srgb, var(--zai-danger) 60%, var(--zai-border)); color: var(--zai-danger); }
.zai-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--zai-danger) 11%, transparent); }
.zai-btn-quiet { border-color: transparent; color: var(--zai-muted); padding: 0 7px; }
.zai-btn-quiet:hover:not(:disabled) { color: var(--zai-text); }
.zai-btn-sm { min-height: 24px; padding: 0 8px; font-size: 11.5px; }
.zai-link-btn { padding: 0; border: 0; background: transparent; color: var(--zai-accent); font-size: inherit; cursor: pointer; }
.zai-link-btn:hover { text-decoration: underline; }
.zai-link-btn:focus-visible { outline: 2px solid var(--zai-focus); outline-offset: 2px; border-radius: 3px; }

.zai-account-card { padding: 9px 10px; border: 1px solid var(--zai-border); border-radius: 9px; background: color-mix(in srgb, var(--zai-bg) 64%, transparent); }
.zai-account-card[data-disabled="true"] { opacity: .78; }
.zai-account-card-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.zai-account-card-head .zai-account-title { display: flex; align-items: center; gap: 5px; min-width: 0; margin-right: auto; font-size: 12.5px; font-weight: 600; }
.zai-account-title > span:first-child { overflow-wrap: anywhere; }
.zai-status-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--zai-muted); }
.zai-status-dot[data-status="preferred"] { background: var(--zai-accent); }
.zai-status-dot[data-status="ready"] { background: var(--zai-success); }
.zai-status-dot[data-status="unknown"], .zai-status-dot[data-status="cooldown"], .zai-status-dot[data-status="exhausted"] { background: var(--zai-warn); }
.zai-status-dot[data-status="unconfigured"], .zai-status-dot[data-status="disabled"] { background: var(--zai-muted); opacity: .7; }
.zai-card-actions { display: inline-flex; align-items: center; gap: 2px; flex: none; }
.zai-account-card-meta { display: flex; align-items: baseline; gap: 4px 10px; flex-wrap: wrap; margin-top: 5px; color: var(--zai-muted); font-size: 11.5px; }
.zai-account-card-meta strong { color: var(--zai-text); font-weight: 500; font-variant-numeric: tabular-nums; }
.zai-account-card-meta .zai-error-text { color: var(--zai-warn); overflow-wrap: anywhere; }
.zai-models { display: flex; flex-direction: column; gap: 8px; }
.zai-model-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.zai-model-form .zai-form-title, .zai-model-form .zai-field.full, .zai-model-form .zai-form-actions { grid-column: 1 / -1; }
.zai-checks { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; color: var(--zai-text); font-size: 12px; }
.zai-check { display: inline-flex; align-items: center; gap: 6px; }
.zai-form { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding: 10px; border: 1px solid var(--zai-border); border-radius: 9px; background: color-mix(in srgb, var(--zai-base) 45%, transparent); }
.zai-form-title { margin: 0; font-size: 12px; font-weight: 600; }
.zai-field { display: flex; flex-direction: column; gap: 4px; color: var(--zai-muted); font-size: 11.5px; }
.zai-input, .zai-select { width: 100%; height: 34px; padding: 0 10px; border: 1px solid var(--zai-border-strong); border-radius: 7px; background: var(--zai-bg); color: var(--zai-text); font-size: 12.5px; outline: none; }
.zai-input::placeholder { color: var(--zai-muted); opacity: .75; }
.zai-input:focus, .zai-select:focus { border-color: var(--zai-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--zai-accent) 18%, transparent); }
.zai-input:disabled, .zai-select:disabled { opacity: .6; cursor: default; }
.zai-key-row { display: flex; align-items: stretch; gap: 6px; }
.zai-key-row .zai-input { min-width: 0; flex: 1; }
.zai-hint { margin: 0; color: var(--zai-muted); font-size: 11px; line-height: 1.55; }
.zai-form-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.zai-confirm { display: flex; align-items: center; gap: 6px 8px; flex-wrap: wrap; margin-top: 7px; padding: 7px 8px; border-radius: 7px; background: color-mix(in srgb, var(--zai-danger) 8%, transparent); color: var(--zai-muted); font-size: 11.5px; }
.zai-confirm span { flex: 1 1 150px; overflow-wrap: anywhere; }
.zai-switch { position: relative; flex: none; width: 28px; height: 16px; padding: 0; border: 0; border-radius: 99px; background: color-mix(in srgb, var(--zai-muted) 38%, transparent); cursor: pointer; transition: background .15s ease; }
.zai-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--zai-text); transition: transform .15s ease; }
.zai-switch[aria-checked="true"] { background: var(--zai-accent); }
.zai-switch[aria-checked="true"]::after { transform: translateX(12px); background: var(--zai-base); }
.zai-switch:focus-visible { outline: 2px solid var(--zai-focus); outline-offset: 2px; }
.zai-switch:disabled { opacity: .5; cursor: default; }

.zai-settings { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 760px; padding: 2px 2px 26px; }
.zai-settings-title { margin: 0; font-size: 19px; line-height: 1.3; font-weight: 600; letter-spacing: -.01em; }
.zai-settings-intro { margin: -6px 0 2px; max-width: 680px; color: var(--zai-muted); font-size: 13px; line-height: 1.65; }
.zai-card { padding: 14px 16px; border: 1px solid var(--zai-border); border-radius: 12px; background: color-mix(in srgb, var(--zai-bg) 64%, transparent); }
.zai-settings-card { display: flex; flex-direction: column; gap: 10px; }
.zai-settings-card > h3 { margin: 0; font-size: 13px; font-weight: 600; }
.zai-settings-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 16px; }
.zai-setting-row { display: flex; flex-direction: column; gap: 5px; }
.zai-setting-row > span { color: var(--zai-muted); font-size: 12px; }
.zai-rules { margin: 0; padding-left: 20px; color: var(--zai-muted); font-size: 12.5px; line-height: 1.7; }
.zai-rules li + li { margin-top: 4px; }
.zai-rules strong { color: var(--zai-text); font-weight: 500; }
.zai-notice { margin: 0; padding: 10px 12px; border-left: 2px solid var(--zai-accent); border-radius: 0 8px 8px 0; background: color-mix(in srgb, var(--zai-accent) 7%, transparent); color: var(--zai-muted); font-size: 12px; line-height: 1.65; }
.zai-retry-box { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 14px; border: 1px solid var(--zai-border); border-radius: 10px; background: var(--zai-bg); }
.zai-retry-box p { margin: 0; color: var(--zai-muted); }

@media (max-width: 900px) {
  .zai-trigger-account { display: none; }
}
@media (max-width: 680px) {
  .zai-model-form { grid-template-columns: 1fr; }
  .zai-trigger-pct { display: none; }
  .zai-trigger { padding: 0 8px; }
  .zai-settings { padding-bottom: 20px; }
  .zai-card { padding: 12px; }
}
`

    function interpolate(template, params) {
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (_, key) => params[key] === undefined ? `{${key}}` : String(params[key]))
    }

    function messageOf(error) {
      if (error && typeof error === 'object' && typeof error.message === 'string') return error.message
      return String(error ?? '')
    }

    function clampPercent(value) {
      const number = Number(value)
      return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : 0
    }

    function toneOf(percent) {
      if (percent === undefined || percent === null || !Number.isFinite(Number(percent))) return 'normal'
      if (Number(percent) >= 99.999) return 'danger'
      if (Number(percent) >= 80) return 'warn'
      return 'normal'
    }

    function formatCountdown(ms, t) {
      if (!Number.isFinite(ms) || ms <= 0) return t('now')
      const seconds = Math.ceil(ms / 1000)
      if (seconds < 60) return `${seconds}s`
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) return `${minutes}m`
      const hours = Math.floor(minutes / 60)
      const remMinutes = minutes % 60
      if (hours < 24) return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`
      const days = Math.floor(hours / 24)
      return `${days}d ${hours % 24}h`
    }

    function formatDateTime(ms, locale) {
      const date = new Date(ms)
      if (!Number.isFinite(date.getTime())) return '—'
      try {
        return date.toLocaleString(locale || 'zh', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      } catch {
        return date.toLocaleString('zh', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      }
    }

    function formatClock(ms, locale) {
      const date = new Date(ms)
      if (!Number.isFinite(date.getTime())) return '—'
      try {
        return date.toLocaleTimeString(locale || 'zh', { hour: '2-digit', minute: '2-digit' })
      } catch {
        return date.toLocaleTimeString('zh', { hour: '2-digit', minute: '2-digit' })
      }
    }

    function formatTokens(value) {
      const number = Number(value)
      return Number.isFinite(number) ? number.toLocaleString('en-US') : '—'
    }

    function planText(level, t, version) {
      const hasLevel = typeof level === 'string' && level.trim() !== ''
      const pretty = hasLevel ? level.trim().toLowerCase() : ''
      const label = hasLevel
        ? (pretty === 'lite' ? 'Lite' : pretty === 'pro' ? 'Pro' : pretty === 'max' ? 'Max' : level.trim())
        : ''
      const versionLabel = version === 'v3' ? t('planV3') : version === 'v2' ? t('planV2') : ''
      if (label && versionLabel) return `${label} · ${versionLabel}`
      if (versionLabel) return versionLabel
      return label ? interpolate(t('planLabel'), { level: label }) : t('planUnknown')
    }

    function quotaText(account, t) {
      const windows = account?.quota?.windows
      if (!windows) return '—'
      const parts = []
      if (windows.session) parts.push(`${t('fiveHourShort')} ${Math.round(clampPercent(windows.session.usedPercent))}%`)
      if (windows.weekly) parts.push(`${t('weekShort')} ${Math.round(clampPercent(windows.weekly.usedPercent))}%`)
      return parts.length > 0 ? parts.join(' · ') : '—'
    }

    function statusText(account, t, now, showPreferred = true) {
      switch (account?.planStatus) {
        case 'ready': return account.preferred && showPreferred ? t('preferred') : t('statusReady')
        case 'unknown': return account.quota?.error ? t('statusUnknownError') : t('statusUnknown')
        case 'cooldown': {
          const duration = formatCountdown(Math.max(0, Number(account.cooldownUntil) - now), t)
          return interpolate(t('statusCooldown'), { duration })
        }
        case 'exhausted': {
          if (account.recoveryAt) {
            return interpolate(t('statusExhausted'), { duration: formatCountdown(Math.max(0, account.recoveryAt - now), t) })
          }
          return t('statusExhaustedUnknown')
        }
        case 'unconfigured': return t('statusUnconfigured')
        case 'disabled': return t('statusDisabled')
        default: return ''
      }
    }

    // ZCode's Z.ai app/provider mark (Apache-2.0, zai-org/ZCode), used for the
    // settings navigation entry. Self-contained geometry with a local gradient.
    function ZCodeIcon({ size = 18 }) {
      const rawId = useId()
      const gradientId = `zai-zcode-bg-${String(rawId).replace(/[^A-Za-z0-9_-]/g, '')}`
      return h('svg', {
        width: size, height: size, viewBox: '0 0 18 18', fill: 'none',
        'aria-hidden': true, focusable: false, style: { display: 'block' },
      },
        h('defs', null, h('linearGradient', {
          id: gradientId, x1: '8.75', y1: '17.32', x2: '8.75', y2: '0.1875', gradientUnits: 'userSpaceOnUse',
        },
          h('stop', { stopColor: '#000000' }),
          h('stop', { offset: '1', stopColor: '#151718' }),
        )),
        h('path', {
          d: 'M2.91528 17.32C1.40918 17.32 0.183716 16.0946 0.183716 14.5885V2.91906C0.183716 1.41296 1.40918 0.1875 2.91528 0.1875H14.5847C16.0908 0.1875 17.3163 1.41296 17.3163 2.91906V14.5885C17.3163 16.0946 16.0908 17.32 14.5847 17.32H2.91528Z',
          fill: `url(#${gradientId})`,
        }),
        h('path', {
          d: 'M14.5847 0.367454C15.9918 0.367454 17.1325 1.50817 17.1325 2.91529V14.5847C17.1325 15.9918 15.9918 17.1325 14.5847 17.1325H2.91529C1.50817 17.1325 0.367454 15.9918 0.367454 14.5847V2.91529C0.367454 1.50817 1.50817 0.367454 2.91529 0.367454H14.5847ZM14.5847 0H2.91529C2.13652 0 1.40459 0.303149 0.853871 0.853871C0.303149 1.40459 0 2.13652 0 2.91529V14.5847C0 15.3635 0.303149 16.0954 0.853871 16.6461C1.40459 17.1969 2.13652 17.5 2.91529 17.5H14.5847C15.3635 17.5 16.0954 17.1969 16.6461 16.6461C17.1969 16.0954 17.5 15.3635 17.5 14.5847V2.91529C17.5 2.13652 17.1969 1.40459 16.6461 0.853871C16.0954 0.303149 15.3635 0 14.5847 0Z',
          fill: '#B7BCBF',
        }),
        h('path', {
          d: 'M9.03854 3.86902L8.2306 5.01755C8.1036 5.19645 7.89598 5.306 7.67092 5.306H3.26767V3.86328C3.26767 3.86902 9.03854 3.86902 9.03854 3.86902Z',
          fill: '#FFFFFF',
        }),
        h('path', {
          d: 'M14.5209 3.86328L7.59573 13.6741H2.97913L9.90426 3.86328H14.5209Z',
          fill: '#FFFFFF',
        }),
        h('path', {
          d: 'M8.46146 13.6732L9.27514 12.5189C9.40214 12.34 9.60975 12.2305 9.83482 12.2305H14.2323V13.6732H8.46146Z',
          fill: '#FFFFFF',
        }),
      )
    }

    function QuotaGlyph({ size = 18, session, weekly }) {
      const center = 9
      const outerR = 6.5
      const innerR = 3.35
      const outerC = 2 * Math.PI * outerR
      const innerC = 2 * Math.PI * innerR
      const outerP = session === undefined || session === null ? 0 : clampPercent(session)
      const innerP = weekly === undefined || weekly === null ? 0 : clampPercent(weekly)
      return h('svg', { className: 'zai-glyph', width: size, height: size, viewBox: '0 0 18 18', 'aria-hidden': true },
        h('circle', { className: 'zai-glyph-track', cx: center, cy: center, r: outerR, strokeWidth: 2 }),
        outerP > 0 ? h('circle', {
          className: 'zai-glyph-session', cx: center, cy: center, r: outerR, strokeWidth: 2,
          'data-tone': toneOf(outerP), strokeDasharray: `${(outerC * outerP / 100).toFixed(2)} ${outerC.toFixed(2)}`,
          transform: 'rotate(-90 9 9)',
        }) : null,
        h('circle', { className: 'zai-glyph-track', cx: center, cy: center, r: innerR, strokeWidth: 1.8 }),
        innerP > 0 ? h('circle', {
          className: 'zai-glyph-weekly', cx: center, cy: center, r: innerR, strokeWidth: 1.8,
          'data-tone': toneOf(innerP), strokeDasharray: `${(innerC * innerP / 100).toFixed(2)} ${innerC.toFixed(2)}`,
          transform: 'rotate(-90 9 9)',
        }) : null,
        outerP === 0 && innerP === 0 ? h('circle', { className: 'zai-glyph-dot', cx: center, cy: center, r: 1.25 }) : null,
      )
    }

    function RefreshIcon({ spinning }) {
      return h('svg', { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', className: spinning ? 'zai-spin' : undefined, 'aria-hidden': true },
        h('path', { d: 'M13.2 5.8A5.5 5.5 0 1 0 13.5 8' }),
        h('path', { d: 'M13.4 2.6v3.4H10' }),
      )
    }

    function CloseIcon() {
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M3.5 3.5l9 9M12.5 3.5l-9 9' }),
      )
    }

    function ChevronIcon({ open }) {
      return h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { transform: open ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform .15s ease' } },
        h('path', { d: 'M4.2 2.5L7.8 6l-3.6 3.5' }),
      )
    }

    function QuotaWindow({ label, window, t, locale }) {
      if (!window) return null
      const used = Math.round(clampPercent(window.usedPercent))
      const remaining = Math.round(clampPercent(window.remainingPercent ?? (100 - used)))
      const resetAt = Number(window.resetAt)
      const hasReset = Number.isFinite(resetAt) && resetAt > 0
      const countdown = hasReset ? resetAt - Date.now() : null
      const tone = toneOf(used)
      const details = Array.isArray(window.details) && window.details.length > 0
        ? window.details.map(item => `${item.modelCode} ${Math.round(clampPercent(Number(item.usage) || 0))}%`).join(' · ')
        : null
      return h('div', { className: 'zai-window' },
        h('div', { className: 'zai-window-head' },
          h('span', { className: 'zai-window-label' }, label),
          h('strong', { className: 'zai-window-percent', 'data-tone': tone }, `${used}% `, h('small', null, t('used'))),
        ),
        h('div', { className: 'zai-bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': used },
          h('span', { className: 'zai-bar-fill', 'data-tone': tone, style: { width: `${used}%` } }),
        ),
        h('div', { className: 'zai-window-foot' },
          h('span', null, `${t('remaining')} ${remaining}%`),
          h('span', null, hasReset
            ? `${t('resetsAt')} ${formatDateTime(resetAt, locale)} · ${formatCountdown(countdown, t)}`
            : t('resetUnknown')),
        ),
        details ? h('div', { className: 'zai-window-details' }, details) : null,
      )
    }

    function createStore(api) {
      let snapshot = { status: 'idle', data: null, error: null, refreshing: false, loadedAt: 0 }
      const listeners = new Set()
      let inflight = null
      const notify = () => {
        for (const listener of [...listeners]) listener()
      }
      const update = patch => {
        snapshot = { ...snapshot, ...patch }
        notify()
      }
      const load = (force = false, afterWrite = false) => {
        if (inflight) {
          if (!force && !afterWrite) return inflight
          return inflight.then(
            () => load(force, false),
            () => load(force, false),
          )
        }
        if (!snapshot.data && snapshot.status !== 'loading') update({ status: 'loading', error: null })
        if (force) update({ refreshing: true })
        const run = (async () => {
          try {
            const data = force ? await api.refresh() : await api.read()
            update({ data, status: 'ready', error: null, loadedAt: Date.now() })
          } catch (error) {
            update({ status: snapshot.data ? 'ready' : 'error', error: messageOf(error) })
          } finally {
            inflight = null
            if (force) update({ refreshing: false })
          }
        })()
        inflight = run
        return run
      }
      return {
        getSnapshot: () => snapshot,
        subscribe: listener => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        load,
        reloadAfterChange: () => load(false, true),
      }
    }

    function useQuotaStore(store, active) {
      const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      useEffect(() => {
        if (!active) return undefined
        let disposed = false
        const tick = () => {
          if (!disposed && document.visibilityState !== 'hidden') void store.load(false)
        }
        tick()
        const timer = setInterval(tick, 15_000)
        const visible = () => { if (document.visibilityState === 'visible') tick() }
        document.addEventListener('visibilitychange', visible)
        return () => {
          disposed = true
          clearInterval(timer)
          document.removeEventListener('visibilitychange', visible)
        }
      }, [active, store])
      return state
    }

    function useCommands(api, store, t) {
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)
      const [errorScope, setErrorScope] = useState('accounts')
      const busyRef = useRef(false)
      const run = useCallback(async command => {
        if (busyRef.current) return { success: false, error: t('busy') }
        setErrorScope(typeof command?.kind === 'string' && command.kind.includes('model') ? 'models' : 'accounts')
        busyRef.current = true
        setBusy(true)
        setError(null)
        try {
          const result = await api.execute(command)
          if (!result || result.success !== true) {
            const failure = result?.error || t('actionFailed')
            setError(failure)
            return { success: false, error: failure }
          }
          await store.reloadAfterChange()
          return result
        } catch (failure) {
          const message = messageOf(failure) || t('actionFailed')
          setError(message)
          return { success: false, error: message }
        } finally {
          busyRef.current = false
          setBusy(false)
        }
      }, [api, store, t])
      return { busy, error, errorScope, clearError: () => setError(null), run }
    }

    function AccountForm({ mode, account, t, busy, onSubmit, onCancel, clearError }) {
      const [name, setName] = useState(mode === 'edit' ? (account?.name ?? '') : '')
      const [key, setKey] = useState('')
      const [showKey, setShowKey] = useState(false)
      const canSave = !busy && name.trim().length > 0 && (mode === 'edit' || key.trim().length > 0)
      const submit = async event => {
        event.preventDefault()
        if (!canSave) return
        const command = mode === 'edit'
          ? { kind: 'update-account', id: account.id, name: name.trim(), ...(key.trim() ? { apiKey: key } : {}) }
          : { kind: 'add-account', name: name.trim(), apiKey: key }
        await onSubmit(command)
      }
      return h('form', { className: 'zai-form', onSubmit: event => { void submit(event) } },
        h('p', { className: 'zai-form-title' }, mode === 'edit' ? t('edit') : t('addAccount')),
        h('label', { className: 'zai-field' },
          h('span', null, t('accountName')),
          h('input', {
            className: 'zai-input', value: name, maxLength: 60, required: true, disabled: busy,
            placeholder: t('accountNamePlaceholder'), autoFocus: true, spellCheck: false,
            onChange: event => { setName(event.target.value); clearError?.() },
          }),
        ),
        h('label', { className: 'zai-field' },
          h('span', null, t('apiKey')),
          h('div', { className: 'zai-key-row' },
            h('input', {
              className: 'zai-input', type: showKey ? 'text' : 'password', value: key,
              required: mode === 'add', disabled: busy, autoComplete: 'off', spellCheck: false,
              placeholder: mode === 'edit' ? t('apiKeyEditHint') : t('apiKeyPlaceholder'),
              onChange: event => { setKey(event.target.value); clearError?.() },
            }),
            h('button', {
              type: 'button', className: 'zai-btn zai-btn-sm', disabled: busy,
              onClick: () => setShowKey(value => !value),
              'aria-label': showKey ? t('hideKey') : t('showKey'),
            }, showKey ? t('hideKey') : t('showKey')),
          ),
        ),
        mode === 'edit' ? h('p', { className: 'zai-hint' }, t('apiKeyEditHint')) : null,
        h('p', { className: 'zai-hint' }, t('apiKeyHint')),
        h('div', { className: 'zai-form-actions' },
          h('button', { type: 'submit', className: 'zai-btn zai-btn-primary', disabled: !canSave }, busy ? t('saving') : t('save')),
          h('button', { type: 'button', className: 'zai-btn', disabled: busy, onClick: onCancel }, t('cancel')),
        ),
      )
    }

    function ModelForm({ mode, model, t, busy, onSubmit, onCancel, clearError }) {
      const [id, setId] = useState(mode === 'edit' ? model.id : '')
      const [name, setName] = useState(mode === 'edit' ? model.name : '')
      const [description, setDescription] = useState(mode === 'edit' ? model.description : '')
      const [contextWindow, setContextWindow] = useState(String(mode === 'edit' ? model.contextWindow : 1000000))
      const [maxTokens, setMaxTokens] = useState(String(mode === 'edit' ? model.maxTokens : 128000))
      const [modalities, setModalities] = useState(mode === 'edit' ? [...(model.inputModalities ?? ['text'])] : ['text'])
      const modalitiesTouched = useRef(false)
      const contextNumber = Number(contextWindow)
      const outputNumber = Number(maxTokens)
      const contextValid = contextWindow !== '' && Number.isSafeInteger(contextNumber) && contextNumber >= 1
      const outputValid = maxTokens !== '' && Number.isSafeInteger(outputNumber) && outputNumber >= 1
      const capacityError = !contextValid
        ? t('contextWindowInvalid')
        : !outputValid
          ? t('maxOutputTokensInvalid')
          : outputNumber >= contextNumber ? t('maxOutputExceedsContext') : ''
      const canSave = !busy
        && id.trim().length > 0
        && name.trim().length > 0
        && capacityError === ''
      const submit = async event => {
        event.preventDefault()
        if (!canSave) return
        await onSubmit({
          kind: mode === 'edit' ? 'update-model' : 'add-model',
          id: id.trim(),
          name: name.trim(),
          description: description.trim(),
          contextWindow: contextNumber,
          maxTokens: outputNumber,
          inputModalities: modalities,
        })
      }
      const toggleImage = event => {
        modalitiesTouched.current = true
        const checked = event.target.checked
        setModalities(previous => checked
          ? (previous.includes('image') ? previous : [...previous, 'image'])
          : previous.filter(item => item !== 'image'))
      }
      return h('form', { className: 'zai-form zai-model-form', onSubmit: event => { void submit(event) } },
        h('p', { className: 'zai-form-title' }, mode === 'edit' ? t('editModel') : t('addModel')),
        h('label', { className: 'zai-field' },
          h('span', null, t('modelId')),
          h('input', {
            className: 'zai-input', value: id, required: true, disabled: busy || mode === 'edit',
            maxLength: 120, spellCheck: false, placeholder: 'glm-5.4',
            onChange: event => {
              const next = event.target.value
              setId(next)
              clearError?.()
              if (mode === 'add' && !modalitiesTouched.current) setModalities(defaultInputModalitiesFor(next))
            },
          }),
        ),
        h('label', { className: 'zai-field' },
          h('span', null, t('modelName')),
          h('input', {
            className: 'zai-input', value: name, required: true, disabled: busy, maxLength: 80,
            placeholder: 'GLM-5.4', onChange: event => { setName(event.target.value); clearError?.() },
          }),
        ),
        h('label', { className: 'zai-field full' },
          h('span', null, t('modelDescription')),
          h('input', {
            className: 'zai-input', value: description, disabled: busy, maxLength: 300,
            placeholder: t('modelDescription'), onChange: event => { setDescription(event.target.value); clearError?.() },
          }),
        ),
        h('label', { className: 'zai-field' },
          h('span', null, t('contextWindow')),
          h('input', {
            className: 'zai-input', type: 'number', value: contextWindow, required: true, disabled: busy,
            min: 1, step: 1,
            onChange: event => { setContextWindow(event.target.value); clearError?.() },
          }),
        ),
        h('label', { className: 'zai-field' },
          h('span', null, t('maxOutputTokens')),
          h('input', {
            className: 'zai-input', type: 'number', value: maxTokens, required: true, disabled: busy,
            min: 1, step: 1,
            onChange: event => { setMaxTokens(event.target.value); clearError?.() },
          }),
        ),
        capacityError ? h('p', {
          className: 'zai-hint full', role: 'alert', style: { color: 'var(--zai-warn)' },
        }, capacityError) : null,
        h('div', { className: 'zai-field full' },
          h('span', null, t('inputTypes')),
          h('div', { className: 'zai-checks' },
            h('label', { className: 'zai-check' },
              h('input', { type: 'checkbox', checked: true, disabled: true, readOnly: true }),
              h('span', null, t('inputText')),
            ),
            h('label', { className: 'zai-check' },
              h('input', {
                type: 'checkbox', checked: modalities.includes('image'), disabled: busy,
                onChange: event => { toggleImage(event); clearError?.() },
              }),
              h('span', null, t('inputImage')),
            ),
          ),
          h('small', { className: 'zai-hint' }, t('imageInputHint')),
          h('small', { className: 'zai-hint' }, t('upstreamMediaHint')),
        ),
        mode === 'edit' ? h('p', { className: 'zai-hint full' }, t('modelIdEditHint')) : null,
        h('div', { className: 'zai-form-actions' },
          h('button', { type: 'submit', className: 'zai-btn zai-btn-primary', disabled: !canSave }, busy ? t('saving') : t('save')),
          h('button', { type: 'button', className: 'zai-btn', disabled: busy, onClick: onCancel }, t('cancel')),
        ),
      )
    }

    function ModelsManager({ data, t, busy, error, clearError, run }) {
      const models = Array.isArray(data?.models) ? data.models : []
      const [editor, setEditor] = useState(null)
      const [confirmId, setConfirmId] = useState(null)
      const canWrite = data?.canWrite !== false
      const maxModels = 50

      useEffect(() => {
        if (editor?.mode === 'edit' && !models.some(model => model.id === editor.id)) setEditor(null)
      }, [models, editor])
      useEffect(() => {
        if (confirmId && !models.some(model => model.id === confirmId)) setConfirmId(null)
      }, [models, confirmId])

      const startAdd = () => {
        clearError?.()
        setConfirmId(null)
        setEditor({ mode: 'add' })
      }
      const startEdit = model => {
        clearError?.()
        setConfirmId(null)
        setEditor({ mode: 'edit', id: model.id, model })
      }
      const cancelEditor = () => {
        clearError?.()
        setEditor(null)
      }
      const submitEditor = async command => {
        const result = await run(command)
        if (result?.success) setEditor(null)
        return result
      }
      const remove = async model => {
        const result = await run({ kind: 'remove-model', id: model.id })
        if (result?.success) setConfirmId(null)
      }

      return h('div', { className: 'zai-models' },
        h('div', { className: 'zai-accounts-top' },
          h('span', { className: 'zai-count' }, interpolate(t('modelCount'), { count: models.length, max: maxModels })),
          h('button', {
            type: 'button', className: 'zai-btn zai-btn-sm',
            disabled: busy || !canWrite || models.length >= maxModels || editor?.mode === 'add',
            onClick: startAdd,
          }, t('addModel')),
        ),
        canWrite ? null : h('p', { className: 'zai-hint' }, t('readOnlyHint')),
        error ? h('div', { className: 'zai-alert', role: 'alert' }, h('span', null, error)) : null,
        editor ? h(ModelForm, {
          key: editor.mode === 'add' ? 'add' : `edit-${editor.id}`,
          mode: editor.mode, model: editor.model, t, busy: busy || !canWrite,
          onSubmit: submitEditor, onCancel: cancelEditor, clearError,
        }) : null,
        models.map(model => {
          const editing = editor?.mode === 'edit' && editor.id === model.id
          return h('div', { key: model.id, className: 'zai-account-card zai-model-card' },
            h('div', { className: 'zai-account-card-head' },
              h('span', { className: 'zai-account-title' },
                h('span', null, model.name),
                h('span', { className: 'zai-chip', 'data-tone': 'muted' }, model.id),
              ),
              h('div', { className: 'zai-card-actions' },
                h('button', {
                  type: 'button', className: 'zai-btn zai-btn-sm zai-btn-quiet',
                  disabled: busy || !canWrite || editing, onClick: () => startEdit(model),
                }, t('edit')),
                h('button', {
                  type: 'button', className: 'zai-btn zai-btn-sm zai-btn-quiet zai-btn-danger',
                  disabled: busy || !canWrite || editing || models.length <= 1,
                  title: models.length <= 1 ? t('lastModelDeleteHint') : undefined,
                  onClick: () => { clearError?.(); setConfirmId(model.id) },
                }, t('delete')),
              ),
            ),
            h('div', { className: 'zai-account-card-meta' },
              h('span', null, `${t('contextWindow')}: ${formatTokens(model.contextWindow)}`),
              h('span', null, `${t('maxOutputTokens')}: ${formatTokens(model.maxTokens)}`),
              h('span', null, `${t('inputTypes')}: ${model.inputModalities.map(item => item === 'image' ? t('inputImage') : t('inputText')).join(' / ')}`),
            ),
            model.description ? h('p', { className: 'zai-hint' }, model.description) : null,
            confirmId === model.id ? h('div', { className: 'zai-confirm' },
              h('span', null, interpolate(t('confirmDeleteModel'), { name: model.name })),
              h('button', { type: 'button', className: 'zai-btn zai-btn-sm zai-btn-danger', disabled: busy, onClick: () => { void remove(model) } }, t('confirmDelete')),
              h('button', { type: 'button', className: 'zai-btn zai-btn-sm', disabled: busy, onClick: () => setConfirmId(null) }, t('cancel')),
            ) : null,
            editing ? h(ModelForm, {
              key: `edit-${model.id}`, mode: 'edit', model, t, busy: busy || !canWrite,
              onSubmit: submitEditor, onCancel: cancelEditor, clearError,
            }) : null,
          )
        }),
      )
    }

    function AccountsManager({ data, t, busy, error, clearError, run }) {
      const accounts = Array.isArray(data?.accounts) ? data.accounts : []
      const showScheduling = accounts.length > 1
      const [editor, setEditor] = useState(null)
      const [confirmId, setConfirmId] = useState(null)
      const canWrite = data?.canWrite !== false
      const maxAccounts = 20

      useEffect(() => {
        if (accounts.length === 0 && editor === null) setEditor({ mode: 'add' })
      }, [accounts.length])
      useEffect(() => {
        if (editor?.mode === 'edit' && !accounts.some(account => account.id === editor.id)) setEditor(null)
      }, [accounts, editor])
      useEffect(() => {
        if (confirmId && !accounts.some(account => account.id === confirmId)) setConfirmId(null)
      }, [accounts, confirmId])

      const startAdd = () => {
        clearError?.()
        setConfirmId(null)
        setEditor({ mode: 'add' })
      }
      const startEdit = account => {
        clearError?.()
        setConfirmId(null)
        setEditor({ mode: 'edit', id: account.id, account })
      }
      const cancelEditor = () => {
        clearError?.()
        setEditor(null)
      }
      const submitEditor = async command => {
        const result = await run(command)
        if (result?.success) setEditor(null)
        return result
      }
      const remove = async account => {
        const result = await run({ kind: 'remove-account', id: account.id })
        if (result?.success) setConfirmId(null)
      }
      const toggle = account => {
        if (busy || !canWrite) return
        void run({ kind: 'set-account-enabled', id: account.id, enabled: !account.enabled })
      }
      return h('div', { className: 'zai-accounts' },
        h('div', { className: 'zai-accounts-top' },
          h('span', { className: 'zai-count' }, interpolate(t('accountsCount'), { count: accounts.length, max: maxAccounts })),
          h('button', {
            type: 'button', className: 'zai-btn zai-btn-sm', disabled: busy || !canWrite || accounts.length >= maxAccounts || editor?.mode === 'add',
            title: accounts.length >= maxAccounts ? t('maxAccountsReached') : undefined,
            onClick: startAdd,
          }, t('addAccount')),
        ),
        canWrite ? null : h('p', { className: 'zai-hint' }, t('readOnlyHint')),
        error ? h('div', { className: 'zai-alert', role: 'alert' }, h('span', null, error)) : null,
        accounts.length === 0 && editor?.mode !== 'add'
          ? h('div', { className: 'zai-empty' },
              h('div', { className: 'zai-empty-icon' }, h(QuotaGlyph, { size: 24 })),
              h('strong', null, t('noAccounts')),
              h('p', null, t('noAccountsHint')),
              h('button', { type: 'button', className: 'zai-btn zai-btn-primary', onClick: startAdd, disabled: busy || !canWrite }, t('addFirstAccount')),
            )
          : null,
        editor?.mode === 'add' ? h(AccountForm, {
          key: 'add', mode: 'add', t, busy: busy || !canWrite,
          onSubmit: submitEditor, onCancel: cancelEditor, clearError,
        }) : null,
        accounts.map(account => {
          const edited = editor?.mode === 'edit' && editor.id === account.id
          const status = statusText(account, t, data.serverTime ?? Date.now(), showScheduling)
          const quotaError = account.quota?.error
          const showQuotaError = quotaError && account.planStatus !== 'unconfigured' && account.planStatus !== 'disabled'
          const manualPriorityLabel = account.manualPriority
            ? interpolate(t('manualPriorityRemaining'), {
                duration: formatCountdown(Math.max(0, Number(account.manualPriorityUntil) - (data.serverTime ?? Date.now())), t),
              })
            : ''
          return h('div', { key: account.id, className: 'zai-account-card', 'data-disabled': String(!account.enabled) },
            h('div', { className: 'zai-account-card-head' },
              h('span', { className: 'zai-account-title' },
                h('span', { className: 'zai-status-dot', 'data-status': account.planStatus }),
                h('span', null, account.name),
                account.manualPriority && showScheduling
                  ? h('span', { className: 'zai-chip', 'data-tone': 'success', title: t('manualPriorityNote') }, manualPriorityLabel)
                  : account.preferred && showScheduling ? h('span', { className: 'zai-chip' }, t('priorityShort')) : null,
                account.quota?.level || account.quota?.planVersion
                  ? h('span', { className: 'zai-chip', 'data-tone': 'muted' }, planText(account.quota.level, t, account.quota.planVersion))
                  : null,
              ),
              h('div', { className: 'zai-card-actions' },
                h('button', {
                  type: 'button', className: 'zai-switch', role: 'switch', 'aria-checked': account.enabled,
                  'aria-label': interpolate(t('toggleAccount'), { name: account.name }),
                  title: account.enabled ? t('enabled') : t('disabled'), disabled: busy || !canWrite,
                  onClick: () => toggle(account),
                }),
                h('button', {
                  type: 'button', className: 'zai-btn zai-btn-sm zai-btn-quiet', disabled: busy || !canWrite || edited,
                  onClick: () => startEdit(account),
                }, t('edit')),
                h('button', {
                  type: 'button', className: 'zai-btn zai-btn-sm zai-btn-quiet zai-btn-danger', disabled: busy || !canWrite || edited,
                  onClick: () => { clearError?.(); setConfirmId(account.id) },
                }, t('delete')),
              ),
            ),
            h('div', { className: 'zai-account-card-meta' },
              h('span', null, status),
              h('strong', null, quotaText(account, t)),
              account.configured === false ? h('span', { className: 'zai-error-text' }, t('keyMissing')) : null,
              showQuotaError ? h('span', { className: 'zai-error-text' }, quotaError) : null,
            ),
            confirmId === account.id ? h('div', { className: 'zai-confirm' },
              h('span', null, interpolate(t('deleteHint'), { name: account.name })),
              h('button', { type: 'button', className: 'zai-btn zai-btn-sm zai-btn-danger', disabled: busy, onClick: () => { void remove(account) } }, t('confirmDelete')),
              h('button', { type: 'button', className: 'zai-btn zai-btn-sm', disabled: busy, onClick: () => setConfirmId(null) }, t('cancel')),
            ) : null,
            edited ? h(AccountForm, {
              key: `edit-${account.id}`, mode: 'edit', account, t, busy: busy || !canWrite,
              onSubmit: submitEditor, onCancel: cancelEditor, clearError,
            }) : null,
          )
        }),
      )
    }

    function QuotaDetail({ data, account, t, locale }) {
      const now = data.serverTime ?? Date.now()
      const windows = account.quota?.windows
      const hasWindows = Boolean(windows && (windows.session || windows.weekly || windows.tools))
      const error = account.quota?.error
      const showScheduling = (data.accounts?.length ?? 0) > 1
      return h('div', { className: 'zai-detail-card' },
        h('div', { className: 'zai-detail-head' },
          h('div', { className: 'zai-detail-name' },
            h('span', null, account.name),
          ),
          h('div', { className: 'zai-detail-badges' },
            account.manualPriority && showScheduling
              ? h('span', { className: 'zai-chip', 'data-tone': 'success', title: t('manualPriorityNote') },
                  interpolate(t('manualPriorityRemaining'), {
                    duration: formatCountdown(Math.max(0, Number(account.manualPriorityUntil) - now), t),
                  }))
              : null,
            account.preferred && !account.manualPriority && showScheduling ? h('span', { className: 'zai-chip' }, t('priorityLabel')) : null,
            account.quota?.level || account.quota?.planVersion
              ? h('span', { className: 'zai-chip', 'data-tone': 'muted' }, planText(account.quota.level, t, account.quota.planVersion))
              : null,
            h('span', {
              className: 'zai-chip',
              'data-tone': account.planStatus === 'ready' || account.planStatus === 'unknown' ? 'success' : 'warn',
            }, statusText(account, t, now, showScheduling)),
          ),
        ),
        account.preferred || !showScheduling ? null : h('p', { className: 'zai-plan-line' }, t('accountOrderHint')),
        error ? h('div', { className: 'zai-alert', 'data-tone': hasWindows ? 'warn' : undefined, role: 'alert' },
          h('strong', null, t('quotaErrorTitle')),
          h('span', null, hasWindows ? interpolate(t('staleQuota'), { message: error }) : error),
        ) : null,
        hasWindows ? h('div', { className: 'zai-windows' },
          windows.session ? h(QuotaWindow, { label: t('fiveHour'), window: windows.session, t, locale }) : null,
          windows.weekly ? h(QuotaWindow, { label: t('weekly'), window: windows.weekly, t, locale }) : null,
          windows.tools ? h(QuotaWindow, { label: t('tools'), window: windows.tools, t, locale }) : null,
        ) : h('p', { className: 'zai-detail-meta' }, error ? '' : t('noQuotaData')),
        !windows?.tools ? null : h('p', { className: 'zai-detail-meta' }, windows.tools.limit !== undefined && windows.tools.remaining !== undefined
          ? interpolate(t('toolsRemaining'), { remaining: Math.round(Number(windows.tools.remaining) || 0), limit: Math.round(Number(windows.tools.limit) || 0) })
          : t('noToolsWindow')),
        data.lastUsed?.accountId === account.id ? h('p', { className: 'zai-detail-meta', role: 'status' },
          interpolate(t('lastUsed'), {
            name: account.name,
            result: data.lastUsed.ok === false ? t('lastUsedFailed') : t('lastUsedSuccess'),
          }),
        ) : null,
      )
    }

    function QuotaView({ data, t, locale, store, state, commands }) {
      const accounts = data.accounts ?? []
      const [focusId, setFocusId] = useState(null)
      const hasExhausted = accounts.some(account => account.planStatus === 'exhausted')
      const hasCooldown = accounts.some(account => account.planStatus === 'cooldown')
      const showOrder = accounts.length > 1
      const canWrite = Boolean(commands) && data.canWrite !== false
      const commandBusy = Boolean(commands?.busy)
      const focused = accounts.find(account => account.id === focusId)
        ?? accounts.find(account => account.id === data.displayAccountId)
        ?? accounts[0]
      const prioritize = account => {
        if (!commands || commandBusy || !canWrite) return
        void commands.run({ kind: 'set-account-priority', id: account.id, minutes: 30 })
      }
      const clearPriority = account => {
        if (!commands || commandBusy || !canWrite) return
        void commands.run({ kind: 'clear-account-priority', id: account.id })
      }
      if (!focused) {
        return h('div', { className: 'zai-empty' },
          h('div', { className: 'zai-empty-icon' }, h(QuotaGlyph, { size: 24 })),
          h('strong', null, t('noAccounts')),
          h('p', null, t('setupHint')),
        )
      }
      return h(React.Fragment, null,
        !data.preferredAccountId
          ? h('div', { className: 'zai-alert', 'data-tone': 'warn', role: 'status' },
              h('span', null, hasExhausted ? t('exhaustedBanner') : hasCooldown ? t('coolingBanner') : t('noAvailableBanner')))
          : null,
        state.error ? h('div', { className: 'zai-alert', role: 'alert' }, h('span', null, state.error)) : null,
        commands?.error ? h('div', { className: 'zai-alert', role: 'alert' }, h('span', null, commands.error)) : null,
        h(QuotaDetail, { data, account: focused, t, locale }),
        showOrder ? h(React.Fragment, null,
          h('div', { className: 'zai-divider' }),
          h('div', { className: 'zai-section-head' },
            h('strong', null, t('accountOrder')),
            h('small', null, t('accountOrderHint')),
          ),
          h('div', { className: 'zai-account-list' },
            accounts.map(account => {
            const priorityDisabled = commandBusy || !canWrite || (!account.manualPriority && !account.eligible)
            const priorityLabel = account.manualPriority ? t('priorityClear') : t('priorityPin')
            const priorityTitle = account.manualPriority
              ? t('manualPriorityNote')
              : account.eligible ? t('priorityTitle') : t('priorityUnavailable')
            return h('div', {
              key: account.id, className: 'zai-account-row',
              'data-active': String(account.id === focused.id),
            },
              h('button', {
                type: 'button', className: 'zai-account-pick',
                'aria-pressed': account.id === focused.id,
                'aria-label': interpolate(t('viewQuotaFor'), { name: account.name }),
                onClick: () => setFocusId(account.id),
              },
                h('span', { className: 'zai-order' }, account.order),
                h('span', { className: 'zai-account-main' },
                  h('span', { className: 'zai-account-name' },
                    h('span', { className: 'zai-status-dot', 'data-status': account.preferred ? 'preferred' : account.planStatus }),
                    h('span', { className: 'zai-account-name-text' }, account.name),
                    account.quota?.level || account.quota?.planVersion
                      ? h('span', { className: 'zai-chip', 'data-tone': 'muted' }, planText(account.quota.level, t, account.quota.planVersion))
                      : null,
                  ),
                ),
                h('span', { className: 'zai-account-metrics' }, quotaText(account, t)),
              ),
              h('button', {
                type: 'button',
                className: 'zai-btn zai-btn-sm zai-btn-quiet zai-row-priority',
                disabled: priorityDisabled,
                title: priorityTitle,
                'aria-label': priorityLabel,
                onClick: () => { if (account.manualPriority) clearPriority(account); else prioritize(account) },
              }, priorityLabel),
            )
            }),
          ),
        ) : null,
        h('div', { className: 'zai-panel-footer' },
          h('span', null, data.accounts.some(account => account.quota?.fetchedAt)
            ? interpolate(t('lastRefreshTime'), { time: formatClock(Math.max(...data.accounts.map(account => account.quota?.fetchedAt || 0)), locale) })
            : t('quotaSource')),
          h('span', { className: 'zai-foot-spacer' }),
          h('span', null, interpolate(t('autoRefreshHint'), { seconds: data.refreshSeconds })),
        ),
      )
    }

    function EmptyForPill({ state, t, store }) {
      if (state.status === 'loading' || state.status === 'idle') {
        return h('div', { className: 'zai-empty', role: 'status' }, h(RefreshIcon, { spinning: true }), h('span', null, t('loading')))
      }
      return h('div', { className: 'zai-retry-box' },
        h('p', { role: 'alert' }, state.error || t('loadFailed')),
        h('button', { type: 'button', className: 'zai-btn zai-btn-primary', onClick: () => { void store.load(false) } }, t('retry')),
      )
    }

    function QuotaPill(props) {
      const { directory, t, getLocale, store, api } = props
      const directoryState = useSyncExternalStore(directory.subscribe, directory.getSnapshot, directory.getSnapshot)
      const active = directoryState?.current?.provider === PROVIDER_ID
      const state = useQuotaStore(store, active)
      const commands = useCommands(api, store, t)
      const [open, setOpen] = useState(false)
      const [position, setPosition] = useState(null)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const panelRef = useRef(null)
      const panelId = useId()
      const locale = getLocale?.() ?? 'zh'
      const data = state.data
      const accounts = data?.accounts ?? []
      const preferred = accounts.find(account => account.id === data?.preferredAccountId) ?? null
      const display = accounts.find(account => account.id === data?.displayAccountId) ?? accounts[0] ?? null
      const triggerAccount = preferred ?? display
      const sessions = triggerAccount?.quota?.windows?.session
      const weekly = triggerAccount?.quota?.windows?.weekly
      const hasAccounts = accounts.length > 0

      useEffect(() => {
        if (!active && open) setOpen(false)
      }, [active, open])

      const hasPosition = position !== null
      useEffect(() => {
        if (open && hasPosition) panelRef.current?.focus?.({ preventScroll: true })
      }, [open, hasPosition])

      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = event => {
          const target = event.target
          if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
          setOpen(false)
        }
        const onKeyDown = event => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          triggerRef.current?.focus?.()
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])

      useLayoutEffect(() => {
        if (!open) {
          setPosition(null)
          return undefined
        }
        const place = () => {
          const trigger = triggerRef.current
          if (!trigger || typeof window === 'undefined') return
          const rect = trigger.getBoundingClientRect()
          const viewportW = window.innerWidth
          const viewportH = window.innerHeight
          const width = Math.min(388, viewportW - 24)
          const left = Math.max(12, Math.min(viewportW - width - 12, rect.right - width))
          const above = rect.top - 12
          const below = viewportH - rect.bottom - 12
          const openBelow = above < 300 && below > above
          const maxHeight = Math.max(0, Math.min(620, (openBelow ? below : above) - 8))
          setPosition(openBelow
            ? { left, top: Math.round(rect.bottom + 8), width, maxHeight }
            : { left, bottom: Math.round(viewportH - rect.top + 8), width, maxHeight })
        }
        place()
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, true)
        return () => {
          window.removeEventListener('resize', place)
          window.removeEventListener('scroll', place, true)
        }
      }, [open])

      if (!active) return null

      let triggerPct = ''
      let triggerStatus = ''
      const hasWindows = Boolean(sessions || weekly)
      const quotaState = preferred?.quota?.status
      const quotaStale = Boolean(preferred && hasWindows && quotaState === 'stale')
      const quotaUnavailable = Boolean(preferred && !hasWindows && quotaState !== 'ok')
      if (state.status === 'loading' && !data) triggerStatus = t('loadingShort')
      else if (!data) {
        triggerStatus = t('loadFailedShort')
      } else if (!hasAccounts) {
        triggerStatus = t('setupShort')
      } else if (preferred && hasWindows) {
        const parts = []
        if (sessions) parts.push(`${t('fiveHourShort')} ${Math.round(clampPercent(sessions.usedPercent))}%`)
        if (weekly) parts.push(`${t('weekShort')} ${Math.round(clampPercent(weekly.usedPercent))}%`)
        triggerPct = parts.join(' · ')
      } else if (preferred) {
        triggerStatus = quotaUnavailable
          ? (preferred.quota?.error ? t('loadFailedShort') : t('loadingShort'))
          : t('statusReady')
      } else {
        if (accounts.some(account => account.planStatus === 'exhausted')) triggerStatus = t('triggerExhausted')
        else if (accounts.some(account => account.planStatus === 'cooldown')) triggerStatus = t('triggerCooling')
        else if (accounts.every(account => !account.enabled)) triggerStatus = t('statusDisabled')
        else triggerStatus = t('triggerNoKey')
      }
      const triggerWarning = Boolean(preferred && (quotaStale || quotaUnavailable))
      const triggerName = triggerAccount?.name ?? ''
      const aria = preferred && hasWindows
        ? (accounts.length > 1
            ? `${interpolate(t('triggerAria'), {
                session: sessions ? Math.round(clampPercent(sessions.usedPercent)) : 0,
                weekly: weekly ? Math.round(clampPercent(weekly.usedPercent)) : 0,
                name: triggerName,
              })}${quotaStale ? ` · ${t('triggerStaleShort')}` : ''}`
            : interpolate(t('triggerAriaStatus'), { status: `${triggerPct}${quotaStale ? ` · ${t('triggerStaleShort')}` : ''}` }))
        : interpolate(t('triggerAriaStatus'), { status: triggerStatus || triggerPct || t('loadingShort') })
      const refreshNow = () => {
        commands.clearError()
        void store.load(true)
      }
      const panel = open && position && typeof document !== 'undefined' ? ReactDOM.createPortal(
        h('div', {
          className: 'zai-scope zai-panel', id: panelId, role: 'dialog', 'aria-label': t('quotaTitle'),
          ref: panelRef, tabIndex: -1,
          style: { left: position.left, width: position.width, maxHeight: position.maxHeight, ...(position.top !== undefined ? { top: position.top } : { bottom: position.bottom }) },
        },
          h('div', { className: 'zai-panel-head' },
            h('div', { className: 'zai-panel-title' },
              h('span', { className: 'zai-trigger-icon' }, h(QuotaGlyph, {
                size: 20,
                session: triggerAccount?.quota?.windows?.session?.usedPercent,
                weekly: triggerAccount?.quota?.windows?.weekly?.usedPercent,
              })),
              h('span', null, t('quotaTitle')),
            ),
          triggerAccount?.quota?.level || triggerAccount?.quota?.planVersion
            ? h('span', { className: 'zai-chip', 'data-tone': 'muted' }, planText(triggerAccount.quota.level, t, triggerAccount.quota.planVersion))
            : null,
            h('button', {
              type: 'button', className: 'zai-icon-btn', disabled: state.refreshing, 'aria-label': t('refresh'),
              title: t('refresh'), onClick: refreshNow,
            }, h(RefreshIcon, { spinning: state.refreshing })),
            h('button', {
              type: 'button', className: 'zai-icon-btn', 'aria-label': t('close'), title: t('close'),
              onClick: () => { setOpen(false); triggerRef.current?.focus?.() },
            }, h(CloseIcon)),
          ),
          h('div', { className: 'zai-panel-body' },
            !data
              ? h(EmptyForPill, { state, t, store })
              : h(QuotaView, { data, t, locale, store, state, commands }),
          ),
        ),
        document.body,
      ) : null

      return h('span', { className: 'zai-scope zai-pill', ref: rootRef },
        h('button', {
          type: 'button', ref: triggerRef, className: 'zai-trigger',
          'data-open': String(open), 'data-muted': String(!preferred || quotaUnavailable),
          'aria-expanded': open, 'aria-haspopup': 'dialog', 'aria-controls': open ? panelId : undefined,
          'aria-label': aria, title: aria,
          onClick: () => {
            if (open) { setOpen(false); return }
            commands.clearError()
            setOpen(true)
          },
        },
          h('span', { className: 'zai-trigger-icon' }, h(QuotaGlyph, {
            size: 18,
            session: preferred && hasWindows ? triggerAccount?.quota?.windows?.session?.usedPercent : undefined,
            weekly: preferred && hasWindows ? triggerAccount?.quota?.windows?.weekly?.usedPercent : undefined,
          })),
          triggerWarning ? h('span', {
            className: 'zai-trigger-warn', 'aria-hidden': true,
            title: quotaStale ? t('triggerStaleShort') : t('loadFailedShort'),
          }, '!') : null,
          triggerPct ? h('span', { className: 'zai-trigger-pct' }, triggerPct) : h('span', { className: 'zai-trigger-pct' }, triggerStatus),
          preferred && triggerName ? h('span', { className: 'zai-trigger-account' }, triggerName) : null,
        ),
        panel,
      )
    }

    function SettingNumber({ label, value, min, max, disabled, onCommit }) {
      const [text, setText] = useState(String(value))
      useEffect(() => { setText(String(value)) }, [value])
      const commit = () => {
        const number = Number(text)
        if (!Number.isInteger(number) || number < min || number > max) {
          setText(String(value))
          return
        }
        if (number === value) {
          setText(String(value))
          return
        }
        void onCommit(number)
      }
      return h('label', { className: 'zai-setting-row' },
        h('span', null, label),
        h('input', {
          className: 'zai-input', type: 'number', value: text, min, max, step: 1,
          disabled, 'aria-label': label,
          onChange: event => setText(event.target.value),
          onBlur: commit,
          onKeyDown: event => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            event.currentTarget.blur()
          },
        }),
      )
    }

    function SettingsPage(props) {
      const { t, getLocale, store, api } = props
      const state = useQuotaStore(store, true)
      const commands = useCommands(api, store, t)
      const locale = getLocale?.() ?? 'zh'
      const data = state.data
      const refresh = () => {
        commands.clearError()
        void store.load(true)
      }
      const header = h(React.Fragment, null,
        h('h2', { className: 'zai-settings-title' }, t('title')),
        h('p', { className: 'zai-settings-intro' }, t('settingsIntro')),
      )
      if (!data) {
        return h('div', { className: 'zai-scope zai-settings' },
          header,
          state.status === 'loading' || state.status === 'idle'
            ? h('div', { className: 'zai-card', role: 'status' }, t('loading'))
            : h('div', { className: 'zai-retry-box' },
                h('p', { role: 'alert' }, state.error || t('loadFailed')),
                h('button', { type: 'button', className: 'zai-btn zai-btn-primary', onClick: () => { void store.load(false) } }, t('retry')),
              ),
        )
      }
      const intervals = [30, 60, 120, 300]
      if (!intervals.includes(data.refreshSeconds)) intervals.push(data.refreshSeconds)
      intervals.sort((a, b) => a - b)
      return h('div', { className: 'zai-scope zai-settings' },
        header,
        state.error ? h('div', { className: 'zai-alert', 'data-tone': 'warn', role: 'status' }, h('span', null, state.error)) : null,
        h('section', { className: 'zai-card zai-settings-card' },
          h('div', { className: 'zai-section-head', style: { margin: 0 } },
            h('h3', { style: { margin: 0, fontSize: 13 } }, t('generalSettings')),
            h('button', { type: 'button', className: 'zai-btn zai-btn-sm', disabled: state.refreshing, onClick: refresh },
              h(RefreshIcon, { spinning: state.refreshing }), state.refreshing ? t('refreshing') : t('refresh')),
          ),
          h('div', { className: 'zai-settings-grid' },
            h('label', { className: 'zai-setting-row' },
              h('span', null, t('region')),
              h('select', {
                className: 'zai-select', value: data.region, disabled: commands.busy || !data.canWrite,
                'aria-label': t('region'),
                onChange: event => { void commands.run({ kind: 'set-region', region: event.target.value }) },
              },
                h('option', { value: 'cn' }, t('regionCN')),
                h('option', { value: 'global' }, t('regionGlobal')),
              ),
              h('p', { className: 'zai-hint' }, t('regionHint')),
            ),
            h('label', { className: 'zai-setting-row' },
              h('span', null, t('refreshInterval')),
              h('select', {
                className: 'zai-select', value: String(data.refreshSeconds), disabled: commands.busy || !data.canWrite,
                'aria-label': t('refreshInterval'),
                onChange: event => { void commands.run({ kind: 'set-refresh-seconds', seconds: Number(event.target.value) }) },
              },
                intervals.map(seconds => h('option', { key: seconds, value: String(seconds) }, interpolate(t('refreshIntervalOption'), { seconds }))),
              ),
              h('p', { className: 'zai-hint' }, t('refreshHint')),
            ),
          ),
        ),
        h('section', { className: 'zai-card zai-settings-card' },
          h('h3', null, t('requestStrategyHeading')),
          h('div', { className: 'zai-settings-grid' },
            h(SettingNumber, {
              label: t('requestImageLimit'), value: data.maxRequestImages, min: 1, max: 50,
              disabled: commands.busy || !data.canWrite,
              onCommit: maxImages => commands.run({ kind: 'set-image-limits', maxImages, maxMegabytes: data.maxRequestImageMegabytes }),
            }),
            h(SettingNumber, {
              label: t('requestImageSizeLimit'), value: data.maxRequestImageMegabytes, min: 1, max: 100,
              disabled: commands.busy || !data.canWrite,
              onCommit: maxMegabytes => commands.run({ kind: 'set-image-limits', maxImages: data.maxRequestImages, maxMegabytes }),
            }),
            h(SettingNumber, {
              label: t('warmupThreshold'), value: data.warmupThresholdPercent, min: 0, max: 100,
              disabled: commands.busy || !data.canWrite || !data.warmupEnabled,
              onCommit: thresholdPercent => commands.run({
                kind: 'set-warmup-config', enabled: data.warmupEnabled, thresholdPercent, cooldownMinutes: data.warmupCooldownMinutes,
              }),
            }),
            h(SettingNumber, {
              label: t('warmupCooldown'), value: data.warmupCooldownMinutes, min: 1, max: 1440,
              disabled: commands.busy || !data.canWrite || !data.warmupEnabled,
              onCommit: cooldownMinutes => commands.run({
                kind: 'set-warmup-config', enabled: data.warmupEnabled, thresholdPercent: data.warmupThresholdPercent, cooldownMinutes,
              }),
            }),
          ),
          h('label', { className: 'zai-check' },
            h('input', {
              type: 'checkbox', checked: data.warmupEnabled, disabled: commands.busy || !data.canWrite,
              onChange: event => { void commands.run({
                kind: 'set-warmup-config', enabled: event.target.checked,
                thresholdPercent: data.warmupThresholdPercent, cooldownMinutes: data.warmupCooldownMinutes,
              }) },
            }),
            t('warmupEnable'),
          ),
          h('p', { className: 'zai-hint' }, t('requestImageHint')),
          h('p', { className: 'zai-hint' }, t('warmupHint')),
          data.warmupLast
            ? h('p', { className: 'zai-hint' }, interpolate(t('warmupLast'), {
                name: data.warmupLast.name,
                result: data.warmupLast.ok ? t('warmupLastSuccess') : t('warmupLastFailure'),
                time: formatDateTime(data.warmupLast.at, locale),
              }))
            : null,
        ),
        h('section', { className: 'zai-card zai-settings-card' },
          h('h3', null, t('modelsHeading')),
          h(ModelsManager, {
            data, t, busy: commands.busy,
            error: commands.errorScope === 'models' ? commands.error : null,
            clearError: commands.clearError, run: commands.run,
          }),
        ),
        h('section', { className: 'zai-card zai-settings-card' },
          h('h3', null, t('accountsHeading')),
          h(AccountsManager, {
            data, t, busy: commands.busy,
            error: commands.errorScope === 'accounts' ? commands.error : null,
            clearError: commands.clearError, run: commands.run,
          }),
        ),
        h('section', { className: 'zai-card zai-settings-card' },
          h('h3', null, t('schedulesHeading')),
          h('ol', { className: 'zai-rules' },
            h('li', null, t('schedulesRule1')),
            h('li', null, t('schedulesRule2')),
            h('li', null, t('schedulesRule3')),
            h('li', null, t('schedulesRule4')),
          ),
          h('p', { className: 'zai-notice' }, t('schedulesNote')),
          h('p', { className: 'zai-hint' }, t('manualPriorityNote')),
        ),
      )
    }

    function mountStyles() {
      if (typeof document === 'undefined') return () => {}
      const existing = document.getElementById(STYLE_ID)
      if (existing) return () => {}
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      document.head.appendChild(style)
      return () => {
        if (style.parentNode) style.parentNode.removeChild(style)
      }
    }

    function parseCommand(raw) {
      if (!raw || typeof raw !== 'object') throw new TypeError('无效的账号命令')
      const kinds = [
        'add-account', 'update-account', 'remove-account', 'set-account-enabled',
        'set-account-priority', 'clear-account-priority', 'set-region', 'set-refresh-seconds', 'refresh',
        'set-image-limits', 'set-warmup-config',
        'add-model', 'update-model', 'remove-model',
      ]
      if (!kinds.includes(raw.kind)) throw new TypeError('不支持的账号操作')
      return raw
    }

    const remoteContribution = {
      package: PACKAGE_NAME,
      descriptors: [
        {
          id: `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/read`,
          service: REMOTE_NAMESPACE, namespace: REMOTE_NAMESPACE, method: 'read',
          invocation: { kind: 'direct' }, parameters: [],
          result: { mode: 'strict', typeSymbol: `${PACKAGE_NAME}#ZaiCodingPlanState`, schema: { parse: value => value }, create: () => ({ parse: value => value }), decode: value => value },
        },
        {
          id: `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/execute`,
          service: REMOTE_NAMESPACE, namespace: REMOTE_NAMESPACE, method: 'execute',
          invocation: { kind: 'direct' },
          parameters: [{
            name: 'command', wire: 'command', source: 'json',
            codec: { mode: 'strict', typeSymbol: `${PACKAGE_NAME}#ZaiCodingPlanCommand`, schema: { parse: parseCommand }, create: () => ({ parse: parseCommand }), decode: parseCommand },
          }],
          result: { mode: 'strict', typeSymbol: `${PACKAGE_NAME}#ZaiCodingPlanWriteResult`, schema: { parse: value => value }, create: () => ({ parse: value => value }), decode: value => value },
        },
      ],
    }

    const inject = ['slots', 'locale', 'remote']

    function apply(ctx) {
      ctx.effect(() => mountStyles(), 'zai-coding-plan: styles')
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'zai-coding-plan: locale')
      const mounted = ctx.remote.$mount(remoteContribution)
      ctx.effect(async () => { await mounted }, 'zai-coding-plan: remote')
      const t = ctx.locale.bind(NS)
      const getLocale = () => ctx.locale.getLocale().active
      // `ctx.remote.$mount()` registers a dynamic nested service on
      // `ctx.remote`; Cordis requires every nested `remote:<name>` access to be
      // declared through inject, so mount the UI from the injected child
      // context instead of reading `ctx.remote.zaiCodingPlan` on the bare ctx.
      ctx.inject(['remote:zaiCodingPlan'], connected => {
        const rpc = connected.remote.zaiCodingPlan
        const unwrap = result => {
          if (!result || result.ok !== true) throw new Error(result?.error?.message || 'DSH 远程调用失败')
          return result.value
        }
        const api = {
          read: async () => {
            await mounted
            return unwrap(await rpc.read())
          },
          execute: async command => {
            await mounted
            return unwrap(await rpc.execute(command))
          },
        }
        api.refresh = async () => {
          const result = await api.execute({ kind: 'refresh' })
          if (!result || result.success !== true) throw new Error(result?.error || t('loadFailed'))
          return api.read()
        }
        const store = createStore(api)

        connected.slots.inject('settings.section', () => connected.slots.register({
          name: 'settings.section', id: SETTINGS_SECTION_ID, order: 21,
          label: () => t('settingsNav'),
          inject: () => ({ t, getLocale, store, api }),
        }, SettingsPage))

        connected.slots.inject('settings.section.icon', () => connected.slots.register({
          name: 'settings.section.icon', id: SETTINGS_SECTION_ID,
        }, ({ size }) => h(ZCodeIcon, { size: size || 18 })))

        connected.inject(['modelDirectories'], child => {
          const dispose = child.slots.inject('conversation.input.right', () => child.slots.register({
            name: 'conversation.input.right', id: 'zai-coding-plan-quota', order: 1000,
            inject: sessionId => ({
              t, getLocale, store, api,
              sessionId: String(sessionId),
              directory: child.modelDirectories.directoryFor(sessionId).store,
            }),
          }, QuotaPill))
          child.effect(() => dispose)
        })
      })
    }

    return { inject, apply }
  },
})
