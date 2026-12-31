# Orca TAPD 插件设计

日期：2026-12-31

## 目标

把工作台里已经在用的 TAPD 待办做成独立 Orca 插件。右栏能看到指派给当前用户的需求、缺陷和任务，按项目和迭代分组，并支持筛选、详情、改状态、批量改状态、详情图片和派给 Orca agent。

市场插件 [TAPD 待办](https://orca.dev/plugins/li363920783/orca-tapd-todo) 继续装着。新插件先本地加载使用，确认好用后再决定是否卸载旧插件、是否发布。

## 不做

- 不改 `workbench-desktop`
- 不改、不卸载市场插件 `li363920783.tapd-todo`
- 不做任务卡、仓库关联、Multica 派单、终端 AI、Figma / Apifox 对齐
- 不新建 worktree
- 不在真实 TAPD 单子上自动跑改状态测试
- 本次不发布到插件市场

## 架构

插件目录：`D:\job\code\orca-tapd`

插件 id：`tapd`。显示名：`TAPD`。不使用保留前缀 `orca-`。`publisher` 留给 Orca 按本地目录填写。

形态：`trusted-worker` + 右栏 components 面板。

- Worker：读令牌、访问 `https://api.tapd.cn`、拉看板和详情、改状态、下载详情图片、列 Orca 工作区、派单、更新状态栏、轮询和通知。
- 面板：只展示和操作，通过 `plugin.request` 向 worker 要数据。面板不直连 TAPD。

权限：

- `storage:own`：看板缓存、已见单号、已派单记录、按 TAPD 项目记住的派单工作区
- `secrets:own`：TAPD 令牌
- `settings:own`：关闭的项目、轮询间隔、默认派单 agent
- `workspace:read`：列出已有工作区供派单
- `agent:launch`：在已有工作区启动 agent
- `notifications:show`：发现新单子时通知

令牌：

- 只存在插件 secrets，不进设置、storage、仓库和日志
- 首次 secrets 为空时，从 `~/.cursor/mcp.json` 的 `mcp-server-tapd` / `TAPD_ACCESS_TOKEN` 导入
- 用户主动清除后不再自动导入
- 请求头使用 `Authorization: Bearer <token>`

身份和项目：

- 用 `/users/info` 取当前用户 nick
- 用 `/workspaces/user_participant_projects` 列出参与项目
- 排除 `category === organization` 和名称「示例空间」
- 设置里可关闭某些项目，默认全部开启

状态栏：显示未完成数量。Worker 启动后先拉一次，之后默认每 15 分钟刷新。有新单子时发桌面通知。

## 面板

右栏从上到下：

1. 顶栏：当前用户、上次刷新时间、刷新
2. 筛选：项目（默认全部）、需求 / 缺陷 / 任务开关、状态、标题或单号搜索
3. 批量栏：勾选后出现「改状态」。只列出至少一张单现在能去的状态；到不了的单跳过
4. 分组列表：按「项目 + 迭代」分组；无迭代进入「未规划迭代」；组头可折叠；组内按创建时间从新到旧；每行显示类型、标题、状态、创建时间
5. 详情：点一行打开。显示状态、迭代、处理人、优先级、描述（文字和图片）、评论、可流转状态。可「在 TAPD 打开」，可派给已有 Orca 工作区和 agent

默认只显示未完成：

- 任务：`status !== done`
- 需求、缺陷：排除该项目工作流终态

市场插件默认列表里的「已上线」等终态单，不出现在本插件默认列表。

派单：

- 只使用已经存在的 Orca 工作区
- 默认 agent 为当前机器已安装的默认 agent，可在设置中改
- prompt 包含类型、单号、标题、链接、状态、优先级和描述摘要
- 同一张单成功派过一次后，按钮显示「已派单」，再次点击不再启动
- 按 TAPD 项目记住上次选择的工作区

## 数据流

1. 面板打开后向 worker 要看板。有缓存先回缓存，同时按需刷新。
2. Worker 取当前用户和参与项目，跳过设置中关闭的项目。
3. 每个项目并行拉需求、缺陷、任务。接口按处理人模糊匹配，本地再精确复核 nick。补状态名和迭代名。
4. 全部项目合并后按创建时间从新到旧排序。面板再按项目和迭代分组。
5. 单个项目失败不影响其他项目，失败信息显示在列表上方。
6. 打开详情时再拉正文、评论和可流转状态。
7. 改状态或批量改状态成功后刷新看板。完成后的单从默认列表移除。
8. 详情图片由 worker 用令牌下载，把图片数据交给面板。面板不直连 TAPD 图片地址。
9. 流转到「已解决」「已拒绝」「拒绝」或状态 `rejected` 时，处理人改回创建人，与工作台一致。
10. 任务可流转到未开始 / 进行中 / 已完成。需求和缺陷只提供当前状态允许、且无需补必填字段的下一步。

看板请求字段包含 `created`。排序键：`created` 降序，其次 `id`，再次 `key`。

## 出错时

- 没有令牌：面板提示配置令牌，不发 TAPD 请求
- 令牌无效：提示重新保存令牌，保留已显示的旧列表
- 网络超时或 TAPD 报错：顶栏显示原因，可刷新重试
- 单个项目失败：其他项目照常显示，失败项目单独报错
- 改状态失败：该单保持原状态，详情显示 TAPD 原因
- 需要必填字段才能流转：按钮禁用，提示去 TAPD 操作
- 图片失败：正文仍显示，图片位置给出失败提示
- 派单失败：详情显示 Orca 错误，不记成已派单
- 轮询失败：只写插件日志，状态栏保持上一次成功数量

评论读取第一页，最多 50 条。描述中的附件保留链接文字，不下载附件。

## 测试

- Worker 用假 TAPD 接口：三类单都能拉到、按用户过滤、终态排除、项目失败隔离、迭代名、详情流转、批量改状态跳过到不了的单、mcp.json 令牌导入、图片下载
- 面板用 Orca 测试工具：筛选、分组折叠、打开详情、批量栏出现
- 本地加载后用真实令牌看右栏：能看到任务、能按项目和迭代分组、详情图片能打开、派单入口可用
- 改状态只在假接口测试，不自动改真实 TAPD 单

验证命令：

- `orca plugin test`
- `orca plugin check`
- `orca plugin validate`
- `npx tsc -p .`

## 文件

```
D:\job\code\orca-tapd\
  orca-plugin.json
  package.json
  tsconfig.json
  src\protocol.ts
  src\worker.ts
  src\panel.tsx
  src\tapd\tapdClient.ts
  src\tapd\tapdService.ts
  src\tapd\normalize.ts
  src\tapd\descriptionParts.ts
  src\tapd\previewImage.ts
  src\tapd\batchTransition.ts
  src\tapd\closing.ts
  src\tapd\tokenSource.ts
  src\tapd\*.test.ts
  src\panel.test.tsx
  docs\superpowers\specs\2026-12-31-orca-tapd-design.md
```

TAPD 客户端、归一化、分组所需字段、流转规则从工作台 `src/core/tapd` 迁到插件内，按插件边界改写，不引用工作台运行时代码。
