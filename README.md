# magpie-dots-search

把小红书内置的“点点” AI 接入 Magpie：作为常驻混合搜索源，所有 `web_search` 查询都会并发调用点点，返回点点回答和引用来源；也可以用工具继续读取笔记正文、图片和评论。不使用本地 OCR，登录态保存在插件自己的 Chrome profile 中。

## 风险提示

- 这个插件用自动化方式驱动一个已登录的小红书网页会话。小红书对识别出的自动化访问可能限流、限制功能或封禁账号。建议使用小号，不要用主力账号。
- 打开 Web search 来源后，**每一次** Magpie 网页搜索都会以这个账号向小红书发出一次查询，并在点点里留下一条新对话（`ai_chat_tab?searchKeyWord=…`）。这是可被平台看到的记录，请自行评估频率和量。

## 安装与启用

```powershell
magpie plugin add D:\ai\apps\magpie-dots-search
magpie plugin on D:\ai\apps\magpie-dots-search
magpie search add D:\ai\apps\magpie-dots-search:dots
```

`dots` 开启后，所有查询都会调用点点，不再按关键词区分；点点失败或超时会返回空，其他搜索源继续返回结果。若要同时出“点点 + 常规网页搜索”结果，可开启内置混合搜索：

```powershell
magpie search mix "magpie-dots-search:dots,tavily,exa,firecrawl,magpie-websearch:anysearch,you,magpie-websearch:keenable,magpie-websearch:parallel,magpie-websearch:tinyfish,magpie-websearch:linkup,magpie-websearch:querit,magpie-websearch:jina,deepseek,magpie-websearch:serper,volcengine,wsa,magpie-websearch:stepfun,magpie-websearch:metaso,magpie-websearch:bocha,magpie-websearch:serpapi,search1api:search1api"
```

上面这条把除 SearXNG（已关闭）外的全部搜索源都设为同时调用，共 21 个源；实测一次普通查询约 20 秒返回 20 条结果。`magpie search` 会逐个列出哪些源带 `mix` 标记，带标记的才会并发参与。

混合模式下的条数上限由 `magpie search count` 控制（1–20，默认 20），不是“源的数量”：每个源各自返回若干条，合并去重后截断到该值。源越多，单次搜索消耗的额度和耗时也越高，某个源失败（如 402/403）只影响它自己。

## 插件选项

```powershell
magpie plugin options D:\ai\apps\magpie-dots-search
```

可用选项：

- `timeoutMs`：`xhs_dots_search` 工具最长等待毫秒数，默认 `50000`。
- `searchTimeoutMs`：通过 `web_search` 搜索源通道调用点点时的等待上限，默认 `26000`（适配 Magpie 搜索源 30 秒超时限制，超时前会先返回已生成的回答与来源）。
- `maxSources`：最多返回的引用来源数量，默认 `15`。
- `profileDir`：默认 `D:\ai\apps\magpie-dots-search\profile`。
- `chromePath`：默认自动查找 Google Chrome。
- `headless`：默认 `true`。

注意：点点常驻后会参与每一次网页搜索，普通搜索也会多等一段时间（通常十几到二十几秒）；这是“每次都带小红书结果”的代价。若只想要更快的普通搜索，可把 `searchTimeoutMs` 调低，但更容易只拿到部分回答。

## 工具

Magpie 会自动把本插件的 3 个工具暴露为本地托管 MCP（`http://127.0.0.1:3425/mcp/magpie/tools/magpie-dots-search`），并在 Codex 等客户端的 Magpie Hub 中注册为：

- `magpie-dots-search__xhs_dots_search`（CLI 中为 `magpie-dots-search_xhs_dots_search`）：问点点任意问题，返回完整回答、会话链接、笔记/网页来源。
- `magpie-dots-search__xhs_dots_note`（CLI 中为 `magpie-dots-search_xhs_dots_note`）：用 `note_id` + `xsec_token`，或完整 `note_url`，读取笔记正文、全部图片、作者、发布时间和评论；默认抓全，自动展开子回复。
- `magpie-dots-search__xhs_dots_collect`（CLI 中为 `magpie-dots-search_xhs_dots_collect`）：批量采集。先用点点搜索，再逐篇抓全笔记；返回已采集、失败和剩余笔记，可继续采集。

命令行测试：

```powershell
magpie tool web_search --query "小红书 海珠区卫生健康考试真题回忆"
magpie tool magpie-dots-search_xhs_dots_search --query "小红书 海珠区卫生健康考试真题回忆"
magpie tool magpie-dots-search_xhs_dots_note --note_id "<笔记ID>" --xsec_token "<点点返回的token>"
magpie tool magpie-dots-search_xhs_dots_collect --query "海珠区卫生健康考试真题回忆" --max_notes 5 --max_comments 0
```

### 抓全笔记

`xhs_dots_note` 的 `max_comments` 默认是 `0`，表示抓取全部评论：会自动点击“展开 N 条回复”、持续滚动加载，直到没有更多或达到笔记声明的评论总数。返回结果里的 `comments.complete`、`comments.declared_count`、`comments.loaded_total` 可以用来核对是否抓全。

如果评论特别多、在 52 秒内没有加载完，`complete` 会是 `false`，`has_more` 为 `true`，可以调大 `timeout_ms` 后重试，或先用 `max_comments` 限制数量。

抓取范围以网页端当前登录账号能加载到的内容为准；已删除、仅 App 可见或触发验证的评论无法保证拿到。图片返回的是 URL 和尺寸，图片里的文字需要下载后用多模态视觉读取，不做本地 OCR。

### 批量采集

`xhs_dots_collect` 会先调用点点搜索，再对来源里的笔记逐篇调用 `xhs_dots_note`。受 Magpie 工具 52 秒上限影响，一次通常只能抓几篇；结果里的 `remaining` 是还没抓的笔记，可以把它们的 `url` 放进下一次的 `note_urls` 继续。

如果一次要保存大量数据，传 `output_path`，完整 JSON 会写到该文件，工具只返回摘要和路径，避免 MCP 输出过长：

```powershell
magpie tool magpie-dots-search_xhs_dots_collect --query "海珠区卫生健康考试真题回忆" --max_notes 20 --max_comments 0 --output_path "D:\ai\apps\magpie-dots-search\output\haizhu.json"
```

## 登录态维护

插件使用 `D:\ai\apps\magpie-dots-search\profile` 里的独立 Chrome 登录态。如果返回未登录、会话接口失败或触发验证，手动打开一次：

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="D:\ai\apps\magpie-dots-search\profile" "https://www.xiaohongshu.com"
```

登录完成后关闭浏览器即可。不要打印、复制或外发 profile 中的 Cookie。
