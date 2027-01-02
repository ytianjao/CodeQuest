# CodeQuest · 主动探索式源码学习平台

> **跨平台 · 零 GC · 分支即学习项目**：以 **Rust（`axum` + `cq-cli`）** 单二进制驱动，通过「直觉预测 → 确定性机制实验 → 真实源码与历史 PR 踩坑反例 → 高频面试迁移验证」四拍子闭环，零实时 AI 依赖吃透核心开源架构。

## 分支拓扑设计（`main` 代码与 `pack/*` 数据彻底解耦）

- **`main` 分支（当前分支）**：仅存放纯粹的产品系统代码（Rust 后端 `cq-server`、离线切片与校验发布器 `cq-cli`、共享契约 `cq-schema`、极简双核前端 `web/` 与设计文档 `docs/`），不含任何具体项目的分析数据或云平台部署配置。
- **`pack/<project>-<tag>` 孤儿数据分支（Git Orphan Branches）**：每个目标开源代码库对应一个无共同历史祖先的独立数据分支，网页端左上角一键秒切学习项目：
  - **`pack/redis-8.12.2`**：基于 `redis/redis` 最新 Tag `8.12.2`，对标《Redis设计与实现》+《Redis使用手册》+ Redis 8 全新内核的书级完全体（7 卷真实用户故事线、32 个核心章节 + 10 条支线、107 处精确 C 源码切片、104 道高频面试与原书深度问答、45 个跨越 2020–2026 的真实合并 PR 故障复盘）。
  - **`pack/pi-v1.12.0`**：基于 `earendil-works/pi` 最新 Tag `v1.12.0`，完整覆盖全部 12 个 Monorepo 子包的 AI Agent 基础设施完全体（7 卷开发者与跨端协同故事线、24 个核心章节 + 8 条支线、84 处精确 TypeScript 源码切片、79 道 Agent Infra 架构面试问答、41 个真实合并 PR 故障复盘）。

## 本地极速运行（单二进制 · 零外部运行时）

```bash
# 编译并启动服务（自动发现本地 .git 或远端 GitHub 中的所有 pack/* 数据分支）
cargo run --release -p cq-server
# 默认监听 http://localhost:8080
```

### 使用 `cq-cli` 并行构建与发布新的代码库分析分支

```bash
# 1. 从目标源码库指定 Tag 切片、离线预分词高亮并通过 5 道确定性质量门禁校验
cargo run --release -p cq-cli -- build \
  --repo /path/to/target-repo \
  --spec /path/to/spec.json \
  --out /tmp/pack-out

# 2. 免切换工作区（不污染 main），通过 Git Plumbing 直接写入无根孤儿分支
cargo run --release -p cq-cli -- publish-branch \
  --dir /tmp/pack-out \
  --git-repo . \
  --branch pack/<project>-<tag>
```

## 核心设计文档

- [产品设计文档 V2.0（极简双核 · 零实时 AI 初版）](./docs/PRD_V2_Minimalist.md)
- [系统架构与前后端技术设计文档 V1.0](./docs/System_Architecture_V1.md)