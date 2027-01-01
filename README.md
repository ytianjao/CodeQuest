# CodeQuest · 主动探索式源码学习平台

> **跨平台 · 零 GC · 分支即学习项目**：以 **Rust（`axum` + `cq-cli`）** 单二进制驱动，通过「直觉预测 → 确定性机制实验 → 真实源码与历史 PR 踩坑反例 → 高频面试迁移验证」四拍子闭环，零实时 AI 依赖吃透核心开源架构。

## 分支拓扑设计（`main` 代码与 `pack/*` 数据彻底解耦）

- **`main` 分支（当前分支）**：仅存放纯粹的产品系统代码（Rust 后端 `cq-server`、离线切片与校验发布器 `cq-cli`、共享契约 `cq-schema`、极简双核前端 `web/` 与设计文档 `docs/`），不含任何具体项目的分析数据或云平台部署配置。
- **`pack/<project>-<tag>` 孤儿数据分支（Git Orphan Branches）**：每个目标开源代码库对应一个无共同历史祖先的独立数据分支，网页端左上角一键秒切学习项目：
  - **`pack/redis-8.12.2`**：基于 `redis/redis` 最新 Tag `8.12.2`（5 条真实产品用户故事线、18 个核心章节 + 6 条支线、67 处精确 C 源码切片、59 道高频后端面试深度问答、30 个跨越 2020–2026 的真实历史架构演进与 Bug 修复 PR 反例）。
  - **`pack/pi-v1.12.0`**：基于 `earendil-works/pi` 最新 Tag `v1.12.0`（5 条开发者真实使用故事线、16 个核心章节 + 6 条支线、52 处跨 Monorepo TypeScript 源码切片、51 道 AI Agent 架构面试深度问答、30 个真实历史与现代 Bug 修复 PR 反例）。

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