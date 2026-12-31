# CodeQuest 系统架构与前后端技术设计文档（V1.0）

> [!IMPORTANT]
> **核心架构决策摘要**：
> 1. **核心语言选型：Rust（跨平台 · 极低资源占用 · 无 GC）**——离线代码分析 CLI 与在线 Web 后端统一采用 Rust 构建，无垃圾回收停顿，单二进制跨 Linux / macOS / Windows 分发，服务端常驻内存 `< 20 MB`。
> 2. **Git 分支即数据集（`main` 代码与 `pack/*` 孤儿数据分支彻底分离）**——`main` 分支仅存放纯粹的前后端与分析工具代码；每个被分析的目标代码库独立写入无共同历史祖先的 **Git 孤儿分支（Orphan Branch，如 `pack/redis-7.2.4`）**，支持多机并行分析不同项目且零合并冲突。
> 3. **单次聚合加载 + 预压缩不可变内存快照**——后端按分支 `commit_sha` 将数据包单次流式解包进无锁内存缓存并预压缩为 Brotli 字节块，热请求服务端处理耗时 **`< 0.1 ms`**，网页端切换分支仅需 **1 次 `< 20 KB` 请求**即可秒切学习项目。

---

## 1. 技术选型论证：为什么选择 Rust + 原生轻量前端

### 1.1 后端与代码分析器语言对比
针对「跨平台、消耗资源少、不需要 GC、适合高响应速度与静态代码分析」四大约束，主流系统语言对比如下：

| 评估维度 | **Rust（最终选型）** | Go | Node.js / TypeScript | C++20 |
| :--- | :--- | :--- | :--- | :--- |
| **垃圾回收 (GC)** | **无 GC**（编译期所有权管理，零 STW 停顿） | 有并发 GC（需预留 2x 堆空间降频） | 有 V8 分代 GC（基础内存开销大） | 无 GC（但手动内存安全风险高） |
| **空载/常驻内存** | **`10 – 18 MB`**（含 10+ 项目热缓存） | `35 – 65 MB` | `70 – 130 MB` | `10 – 16 MB` |
| **跨平台编译与分发** | **`cargo` + `musl`/`zigbuild` 单静态二进制** | 单静态二进制（若绑 C 版 tree-sitter 需 CGO） | 需携带 Node 运行时与 `node_modules` | 跨平台构建链与依赖管理繁琐 |
| **AST 与 Git 原生生态** | 原生绑定 `tree-sitter` + 纯 Rust `gix` (`gitoxide`) | 绑定 `tree-sitter` 需开启 CGO，破坏纯静态交叉编译 | 依赖 WASM 版 `web-tree-sitter`，速度慢 3–5 倍 | 原生 C/C++ 接口，但缺少现代 Web 与 Schema 生态 |
| **前后端契约共享** | `serde` 零拷贝序列化 + 单二进制 `rust-embed` 内嵌前端 | `encoding/json` 反射开销较高 | 前后端同构，但资源消耗不符合约束 | JSON 与 HTTP 生态工程效率低 |

### 1.2 前端技术栈选型
- **零重型框架原生模块化架构（Vanilla ES Modules + CSS Custom Properties）**：
  - 延续已验收原型的轻量架构，**不引入 React / Next.js 等百 KB 级虚拟 DOM 运行时**。
  - 首屏 HTML + CSS + 核心交互 JS 总包体积控制在 **`< 25 KB`（Brotli 压缩后）**，低端手机弱网亦可在 `100 ms` 内完成首屏可交互渲染。

---

## 2. 系统全景拓扑架构

```mermaid
flowchart TD
    subgraph Offline["离线分析与并行分支生产平面 (Local CLI / GitHub Actions Matrix)"]
        SrcA["目标源码库 A: redis@7.2.4"] --> CLI1["cq-cli (Rust: tree-sitter + petgraph)"]
        SrcB["目标源码库 B: sqlite@3.46.0"] --> CLI2["cq-cli (Rust: 并行分析 Worker)"]
    end

    subgraph GitHubRepo["同一 GitHub 仓库的分层分支拓扑 (ytianjao/CodeQuest)"]
        MainBranch["main 分支: 仅存纯净产品代码 (crates/ + web/ + docs/)"]
        PackA["孤儿分支 pack/redis-7.2.4 (纯结构化分片 JSON)"]
        PackB["孤儿分支 pack/sqlite-3.46.0 (纯结构化分片 JSON)"]
    end

    CLI1 -- "gix 无工作区直推 Orphan Commit" --> PackA
    CLI2 -- "并行无冲突独立推送" --> PackB

    subgraph Online["在线极速服务平面 (cq-server: Rust + Axum + Tokio)"]
        Provider["双模分支加载器: GitHub Tarball 单次流式拉取 / 本地 Bare Git gix"]
        Cache["moka 无锁并发缓存: CommitSHA -> Arc<LoadedPack> (预压缩 Brotli 字节块)"]
        API["只读 REST API (/packs, /bootstrap, /shards) + 内嵌静态 Web"]
        Provider --> Cache --> API
    end

    PackA --> Provider
    PackB --> Provider

    subgraph Browser["双端自适应浏览器客户端 (手机 390px / 桌面 1440px)"]
        UI["56px 顶栏分支切换器 + 探索四拍子舞台 + 双端认知地图 + 调用栈抽屉"]
        LocalStore["按 (pack_slug, commit_sha) 命名空间隔离的本地进度存储"]
        UI <--> LocalStore
    end

    API <--> UI
```

---

## 3. Git 多分支隔离协议与 GitHub 存储结构设计

### 3.1 为什么采用「Git 孤儿分支（Orphan Branch）」而非普通子分支或目录

1. **`main` 分支 100% 纯净且克隆极快**：
   - 每个数据分支（命名规范：`pack/<project>-<version>`，例如 `pack/redis-7.2.4`、`pack/nginx-1.26.2`）均创建为**无父节点的根提交（Root Commit / Orphan Branch）**，与 `main` 不共享任何目录树。
   - 开发者执行常规 `git clone --single-branch -b main` 时，Git 只下载 `main` 的代码对象，哪怕仓库里有 50 个大型项目的分析分支，`main` 克隆体积始终保持在 **`< 1 MB`**。
2. **天然支持大规模并行分析**：
   - 10 台分析节点可以同时分析 10 个不同开源项目（或同一项目的不同版本如 `pack/redis-6.2` 与 `pack/redis-7.2`），各自直接推送到 `refs/heads/pack/<slug>`，**物理上不存在任何 Git Merge Conflict**。
3. **零工作区污染提交（Plumbing Direct Commit）**：
   - Rust 分析器 `cq-cli` 使用纯 Rust Git 库 `gix` 直接在 `.git/objects` 中写入 Blob 与 Tree 对象并更新对应 `refs/heads/pack/<slug>` 引用——**全程不需要 `git checkout` 切换本地工作目录**，本地开发者的 `main` 工作区不受丝毫干扰。

### 3.2 面向 GitHub 优化的分片目录协议（`CodeQuest Pack Format v1`）

为了兼顾 **GitHub 存储友好性**（可读 Diff、高 Git Packfile Delta 压缩率、不触发单文件大小限制）与 **前端极致加载速度**（首屏零冗余下载、深挖按需分片拉取），每个 `pack/*` 分支根目录严格遵循以下四层分片结构：

```text
[Orphan Branch: pack/redis-7.2.4]
├── pack.manifest.json          # [~1.5 KB] 分支自描述清单、目标项目版本指纹与分片 SHA256 校验表
├── curriculum/
│   └── quest.json              # [~18 KB]  主线章节、四拍子问答、5类确定性实验配置、支线与终章题
├── topology/
│   └── atlas.json              # [~5 KB]   桌面端零重叠网格拓扑坐标 + 手机端垂直流拓扑顺序
└── symbols/
    ├── index.json              # [~6 KB]   全量符号轻量路由索引 (symbol_id -> shard_id, file, lines)
    └── shards/
        ├── s_0.json            # [~12-28 KB/片] 按 blake3(symbol_id) 首十六进制位切分的 16 个均衡桶
        ├── s_1.json            #   内含精确源码行切片、离线预计算语法高亮 Span、1-hop 上下游调用边
        └── ... (s_0 .. s_f)
```

#### 存储结构针对 GitHub 的三项关键工程优化：
1. **规范化确定性 JSON（Canonical Deterministic JSON）**：
   - `cq-cli` 输出所有 JSON 时强制按字段名字典序排列（`BTreeMap`）、统一 2 空格缩进、数组按确定性 ID 排序。
   - **收益**：重新运行分析器或修订单节题目时，GitHub Commit Diff 精确到具体变动的几行文本，且 Git `packfile` 增量压缩率可达 **10:1**。
2. **确定性内容寻址符号 ID**：
   - `symbol_id = "sym_" + hex(blake3(rel_path + "::" + symbol_kind + "::" + qualified_name))[0..10]`。
   - 取哈希第 1 个十六进制字符（`0`–`f`）自动均匀路由到 `symbols/shards/s_<0..f>.json`（每个分片稳定在 `10–30 KB`），既避免数千个碎文件拖慢 Git Tree 遍历，又避免单一大文件拖慢网络传输。
3. **离线预计算语法高亮区间（Pre-Tokenized Highlight Spans）**：
   - 在离线 `tree-sitter` 扫描阶段，顺带把每行源码的词法高亮区间编码为紧凑三元组 `[start_col, end_col, kind_code]`（`1=keyword, 2=function, 3=type, 4=string, 5=number, 6=comment`）。
   - **收益**：浏览器端渲染源码窗与调用栈抽屉时**零正则解析、零词法分析开销**，同时获得比前端正则精准得多的 AST 级语法着色！

---

## 4. 核心数据 Schema 规范

### 4.1 分支清单 `pack.manifest.json`
```json
{
  "format_version": 1,
  "pack_slug": "redis-7.2.4",
  "branch": "pack/redis-7.2.4",
  "title": "Redis 7.2",
  "subtitle": "一条命令的旅程：从非阻塞接入到键值落库与响应续传",
  "language": "c",
  "upstream": {
    "repo": "redis/redis",
    "tag": "7.2.4",
    "commit": "8f9c2d4a1b7e"
  },
  "stats": {
    "chapter_count": 7,
    "rumor_count": 2,
    "symbol_count": 48,
    "shard_count": 16
  },
  "entry_symbols": ["sym_7a19c201ab", "sym_2b84e199f0", "sym_9c12a833d1"],
  "generated_at": "2026-12-31T00:00:00Z"
}
```

### 4.2 主线课程与声明式实验配置 `curriculum/quest.json`
所有交互实验通过 `instrument` 标签联合类型（Tagged Union：`timeline_state` | `frame_slicer` | `gate_pipeline` | `state_mutation` | `complexity_window`）纯数据化描述，前端无需任何项目特化硬编码：

```json
{
  "quest_title": "一条命令的旅程",
  "chapters": [
    {
      "part": 5,
      "title": "参数校验",
      "primary_symbol": "sym_3865a1c09e",
      "explain_symbol": "sym_3710b4d821",
      "predict": {
        "question": "如果客户端只发了 `SET name`（缺少 value），Redis 会怎么做？",
        "command": "SET name",
        "missing_slot": "value",
        "context_tag": "缺少 value · argc = 2",
        "choices": [
          "自动补一个空字符串 \"\" 作为默认值继续写入数据库",
          "在进入 setCommand 之前，由 processCommand 依据 arity 提前拦截报错",
          "先进入 setCommand 尝试读取 argv[2]，发现空指针后再回滚事务"
        ],
        "correct_index": 1,
        "hint": "查命令表后就已经拿到了 `arity = -3`，最早在哪一步就能拦住它？"
      },
      "activity": {
        "title": "双层参数门禁实验",
        "lead": "切换下方命令形态，观察请求在哪一道门禁被拦截。",
        "instrument": {
          "kind": "gate_pipeline",
          "presets": [
            {
              "label": "SET name",
              "command": "SET name",
              "context": "argc = 2 · SET arity = -3",
              "gates": [
                { "step": "01 · commandCheckArity", "status": "halt", "title": "前置拦截", "detail": "argc=2 < 3，未进 setCommand" },
                { "step": "02 · 选项语法解析", "status": "idle", "title": "未执行", "detail": "等待数量校验" },
                { "step": "03 · setKey 落库", "status": "idle", "title": "未写入", "detail": "未触达" }
              ],
              "reply": { "ok": false, "wire": "-ERR wrong number of arguments for 'set' command" }
            }
          ]
        }
      },
      "explain": {
        "takeaway": "`processCommand` 查得命令定义后立刻调用 `commandCheckArity`。`SET` 的 `arity` 为 `-3`（代表 `argc >= 3`），`SET name` 在触碰 `setCommand` 前即被直接拒绝。",
        "rumor_id": null
      },
      "challenge": {
        "question": "客户端发来 `SET name Alice EX`（共 4 个参数）。它能成功写入数据库吗？",
        "choices": [
          "能，4 >= 3 已满足最小参数数量，直接写入成功",
          "不能，超过 3 个参数会被 commandCheckArity 当场拒绝",
          "能过数量关，但进入 setCommand 后因 EX 缺少秒数报语法错误，不会写入"
        ],
        "answer_index": 2,
        "reason": "`4 >= 3` 通过了第一道框架级数量检查；进入 `setCommand` 后由 `parseExtendedStringArgumentsOrReply` 检出语法错误并中止落库。"
      }
    }
  ],
  "rumors": [],
  "finale_triplets": {}
}
```

### 4.3 符号分片 `symbols/shards/s_3.json`
```json
{
  "shard_id": "s_3",
  "symbols": {
    "sym_3710b4d821": {
      "id": "sym_3710b4d821",
      "symbol": "commandCheckArity",
      "file": "src/server.c",
      "start_line": 3710,
      "end_line": 3718,
      "highlight_lines": [3712, 3713],
      "summary": "正数 arity 要求参数个数严格相等；负数 -N 要求 argc >= N。",
      "deep_note": "将通用数量契约上提至框架层，使四百多个命令处理函数无需重复编写越界检查。",
      "lines": [
        { "no": 3710, "text": "int commandCheckArity(struct redisCommand *cmd, int argc) {", "spans": [[0,3,3],[4,21,2],[22,28,1],[29,41,3],[48,51,3]] },
        { "no": 3712, "text": "    if ((cmd->arity > 0 && cmd->arity != argc) ||", "spans": [[4,6,1],[20,21,5]] },
        { "no": 3713, "text": "        (argc < -cmd->arity)) {", "spans": [] }
      ],
      "calls": [
        { "to": "sym_9a41f012bc", "symbol": "addReplyErrorFormat", "shard": "s_9", "scent": "参数不符 · 写入错误响应并早退" }
      ],
      "called_by": [
        { "from": "sym_3865a1c09e", "symbol": "processCommand", "shard": "s_3", "scent": "查表命中后第一道前置校验" }
      ]
    }
  }
}
```

---

## 5. Rust 工程架构设计（`main` 分支目录结构）

`main` 分支采用标准 Rust Cargo Workspace 组织，前后端与 CLI 共享同一套强类型 Schema：

```text
[Branch: main]
├── Cargo.toml                  # Rust Workspace 根配置 (LTO + strip 极致体积与性能优化)
├── crates/
│   ├── cq-schema/              # 共享强类型数据模型 (serde) + 离线完整性/零重叠几何校验器
│   │   └── src/lib.rs
│   ├── cq-cli/                 # 跨平台离线分析与孤儿分支打包 CLI
│   │   └── src/
│   │       ├── main.rs         # 子命令: analyze / validate / publish-branch / preview
│   │       ├── parser.rs       # tree-sitter 多语言 AST 扫描、函数体切片与预分词高亮生成
│   │       ├── graph.rs        # petgraph 调用图构建、入口 k-hop 裁剪与分片哈希路由
│   │       └── git_pack.rs     # gix (gitoxide) 免切换工作区直接构建并推送 pack/* 孤儿分支
│   └── cq-server/              # 高性能无 GC Web 服务端 (axum + tokio + moka + rust-embed)
│       └── src/
│           ├── main.rs
│           ├── provider.rs     # PackProvider: 本地 Bare Git 读取器 / GitHub Tarball 单次流式加载器
│           ├── cache.rs        # 不可变快照缓存 + Brotli 预压缩零拷贝 Bytes 池
│           └── routes.rs       # /api/v1/packs, /bootstrap, /shards, /hooks/github
├── web/                        # 零框架极简双核前端静态源码 (编译期由 rust-embed 打包进单二进制)
│   ├── index.html
│   ├── styles.css
│   └── js/
│       ├── app.js              # 全局状态协调、顶栏分支切换与键盘快捷键
│       ├── api.js              # Bootstrap 单次加载、内存分片缓存与空闲预取
│       ├── store.js            # 按 (pack_slug, commit_sha) 隔离的本地进度持久化
│       ├── explore.js          # 660px 单焦点四拍子舞台与终章三联推演渲染
│       ├── instruments.js      # 5 类声明式确定性交互实验母版渲染器
│       ├── atlas.js            # 桌面端网格拓扑 + 手机端垂直流拓扑渲染
│       └── drawer.js           # 按需滑出调用栈面包屑源码抽屉
└── docs/
    ├── PRD_V2_Minimalist.md
    └── System_Architecture_V1.md
```

---

## 6. 极速响应与分支切换核心机制（服务端 `< 0.1ms` 原理）

### 6.1 为什么不让前端逐文件请求 GitHub API（关键性能设计）
若前端或后端在用户点击切换分支时逐个调用 GitHub Contents API：
1. 未认证限流仅 `60 次/小时`（带 Token 也仅 `5,000 次/小时`），多人浏览瞬间触发 `403 Rate Limit`。
2. 拉取 `manifest + quest + atlas + 7 个源码文件` 产生多次串行 HTTPS 往返，首屏耗时高达 `600ms – 1.5s`。

**CodeQuest 的零限流高速解法——「单次流式归档快照 + 预压缩不可变内存池」**：
1. **分支目录轻量轮询 / Webhook 驱动**：
   - `cq-server` 仅维护一张极小的分支映射表 `DashMap<PackSlug, BranchHead { branch, commit_sha, title }>`（后台每 `60s` 带 `If-None-Match` 条件请求一次 GitHub `refs/heads/pack/`，304 不消耗配额；或由 GitHub Push Webhook 秒级更新）。
2. **单次流式加载整包（`< 150 KB`）**：
   - 本地/私有部署模式：`gix` 直接从本地 `.git` 对象库按 `commit_sha` 零网络读取全部 JSON 分片（耗时 **`< 3 ms`**）。
   - 云端远程 GitHub 模式：当某个 `(pack_slug, commit_sha)` 首次被访问时，`cq-server` 通过 `singleflight` 合并并发请求，**仅发 1 次 HTTPS 请求**拉取该孤儿分支的压缩归档流（`codeload.github.com/<owner>/<repo>/tar.gz/<commit_sha>`，因孤儿分支只有纯 JSON，整包仅 `80–250 KB`），在内存中流式解压校验耗时 **`< 25 ms`**。
3. **预组装与预压缩零拷贝响应（Zero-Copy Pre-Compressed Bytes）**：
   - 解包瞬间，服务端在内存中一次性拼好 **`bootstrap` 聚合响应**（包含 `manifest` + `quest` + `atlas` + 所有章节主界面直显的 `explain_symbol` 源码切片），并预先用 `brotli` 压缩为不可变的 `bytes::Bytes` 块存入 `moka::sync::Cache<CommitSha, Arc<LoadedPack>>`。
   - **热请求路径**：收到 `GET /api/v1/packs/redis-7.2.4/bootstrap` -> 查得当前 `commit_sha` -> 命中 `Arc<LoadedPack>` -> 比对 `If-None-Match`（命中直返 `304`）或直接克隆 `Bytes` 引用计数指针写出预压缩响应 -> **零磁盘读取、零 JSON 序列化、零实时 CPU 压缩，单核可轻松支撑 `50,000+ RPS`，服务端处理延迟 `< 0.1 ms`！**

### 6.2 网页端切换学习项目时序图

```mermaid
sequenceDiagram
    actor User as 用户 (手机/桌面浏览器)
    participant Web as 极简前端 (web/)
    participant Srv as cq-server (Rust Axum)
    participant Mem as moka 不可变快照缓存
    participant GH as GitHub pack/* 孤儿分支

    User->>Web: 点击顶栏左上角切换项目 -> 选择 "SQLite 3.46"
    Web->>Srv: GET /api/v1/packs/sqlite-3.46.0/bootstrap
    Srv->>Mem: 查找当前分支 HEAD CommitSHA
    alt 内存已缓存该 CommitSHA (99.9% 常态)
        Mem-->>Srv: 返回预压缩 Brotli Bytes (< 0.1ms)
    else 首次访问新推送的分支版本
        Srv->>GH: 单次流式拉取 pack/sqlite-3.46.0 归档 (~140 KB)
        GH-->>Srv: 返回压缩流
        Srv->>Mem: 内存解包 + 组装 Bootstrap + Brotli 预压缩并缓存
        Mem-->>Srv: 返回预压缩 Brotli Bytes
    end
    Srv-->>Web: 200 OK (Content-Encoding: br, ~16 KB, ETag: "commit_sha")
    Web->>Web: 恢复本地 sqlite-3.46.0 专属进度与别名, 单帧渲染新章节与地图
    Note over User,Web: 全程仅 1 次极小请求, 首屏所有 4 拍子步骤已完整就绪!
    User->>Web: 点击代码窗 "调用栈深挖 ->" 追踪深层下游函数
    Web->>Srv: GET /api/v1/packs/sqlite-3.46.0/shards/s_9?rev=commit_sha
    Srv-->>Web: 200 OK (Cache-Control: public, max-age=31536000, immutable)
```

---

## 7. 前后端 HTTP API 契约（极简 4 端点）

| 方法与路径 | 用途 | 缓存策略 | 典型响应大小 (Brotli) |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/health` | 容器存活探针与内存缓存统计 | `no-store` | `~120 B` |
| `GET /api/v1/packs` | 获取所有可切换的 `pack/*` 学习项目列表与默认项目 | `public, max-age=30, stale-while-revalidate=120` | `~600 B` |
| `GET /api/v1/packs/{slug}/bootstrap` | **核心聚合接口**：一次返回清单、课程、地图与主线直显源码窗 | `ETag: "<commit_sha>"`, `public, max-age=60` | **`12 – 22 KB`** |
| `GET /api/v1/packs/{slug}/shards/{shard_id}?rev={sha}` | 调用栈抽屉深挖非主线符号时按分片拉取（同分片邻居一次到位） | 带 `rev` 时 `public, max-age=31536000, immutable` | **`8 – 18 KB`** |

---

## 8. 离线分析流水线工作流（`cq-cli` 如何生产一个数据分支）

初版不依赖运行时 AI，新项目的结构化分支通过**「确定性 AST 静态提取 + 课程配置校验编译」**两步在离线高效产出：

```mermaid
flowchart LR
    Repo["1. 目标开源仓库指定 Tag"] --> Scan["2. cq-cli extract (tree-sitter 提取符号/行号/预高亮/调用图)"]
    Scan --> Spec["3. 课程编排定义 (quest.toml / 离线辅助生成)"]
    Spec --> Validate["4. cq-cli build & validate (行号核验/零悬空符号/地图零重叠校验)"]
    Validate --> Publish["5. cq-cli publish-branch (直推至 origin pack/project-ver)"]
```

`cq-cli validate` 在推送分支前强制执行 **4 道确定性质量门禁**，任何一道失败均拒绝发布，从根源杜绝线上坏数据：
1. **符号引用完整性门禁**：`quest.json` 与 `atlas.json` 引用的所有 `symbol_id` 及 `calls` 边目标必须 100% 存在于 `symbols/shards/*.json`。
2. **源码切片与行号一致性门禁**：校验每个切片起止行号与上游仓库指定 `commit` 的真实源文件完全一致，`highlight_lines` 全部落在 `[start_line, end_line]` 区间内。
3. **实验仪器 Schema 门禁**：强类型校验 5 类交互仪器的选项索引、预设数组非空及状态枚举合法性。
4. **桌面地图几何零重叠门禁**：按桌面最小视口（`860px` 断点下画布 `530×500px`）与卡片标准尺寸（`186×88px`）自动计算所有地图节点的轴对齐包围盒（AABB），确保任意两节点间距 `>= 16px` 留白。

---

## 9. 资源消耗预算与分阶段落地路线图

### 9.1 性能与资源目标（SLA）
- **编译产物**：`cq-server` 静态链接单二进制体积 **`< 8 MB`**（开启 `lto = "thin"`, `codegen-units = 1`, `strip = true`）。
- **运行时内存**：空载 `< 8 MB`；同时在内存中热缓存 **20 个开源项目分支** 时总常驻内存（RSS）**`< 24 MB`**。
- **端到端响应耗时**：
  - 热分支切换（`/bootstrap` 服务端处理）：**`< 0.1 ms`**（同地域网络首屏切换完成 `< 35 ms`）；
  - 冷分支首次拉取解包：**`< 180 ms`**；
  - 调用栈抽屉单次分片展开：同分片 **`0 ms`**，跨分片首次拉取 **`< 20 ms`**。

### 9.2 三阶段工程落地计划
1. **Milestone 1 · 数据协议定型与首个标准孤儿分支（1–2 天）**
   - 建立 `crates/cq-schema` 数据契约与校验器；
   - 将当前已验收的 `Redis 7.2.4` 静态数据转换为首个标准孤儿分支 `pack/redis-7.2.4` 并推送到 GitHub，验证 `main` 与 `pack/*` 分支物理隔离。
2. **Milestone 2 · `cq-server` 极速后端与前端分支切换联调（2–3 天）**
   - 实现 `crates/cq-server`（`axum` + 双模分支加载器 + `moka` Brotli 预压缩内存池 + `rust-embed` 静态前端托管）；
   - 前端左上角面板接入 `GET /api/v1/packs` 与 `/bootstrap`，完成多分支秒级切换与按分支隔离的本地进度存储。
3. **Milestone 3 · `cq-cli` 跨平台静态分析打包器与多项目并行扩充（3–4 天）**
   - 基于 `tree-sitter`（先内置 C / Rust / Go / Python 四大语法器）+ `petgraph` + `gix` 完成 `cq-cli extract / validate / publish-branch`；
   - 产出第 2、第 3 个示范项目分支（如 `pack/sqlite-3.46.0` 或 `pack/tokio-1.40`），验证多分支并行分析与线上无缝切换闭环。
