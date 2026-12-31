# CodeQuest · 主动探索式源码学习平台

> 以 **Brilliant / Apple 大留白单焦点交互** 为准则，通过「直觉预测 → 确定性机制实验 → 真实源码印证 → 新情境迁移验证」四拍子闭环，帮助开发者零规划负担吃透陌生中大型开源项目核心脉络。

## 核心文档索引

- **[产品设计文档 V2.0（极简双核 · 无实时 AI 初版）](./docs/PRD_V2_Minimalist.md)**：基于双端交互验收通过的极简原型制定，涵盖 `56px` 单行双核导航、`660px` 单焦点四拍子学习流、5 类声明式交互实验仪器、双端自适应认知地图与按需调用栈源码抽屉规格。
- **[系统架构与前后端技术设计文档 V1.0](./docs/System_Architecture_V1.md)**：基于跨平台无 GC 的 **Rust（`axum` + `tree-sitter` + `gix`）** 全栈核心，定义 `main` 纯净产品代码与 `pack/*` Git 孤儿数据分支彻底隔离的多分支并行分析架构、GitHub 确定性分片 JSON 存储协议及 `< 0.1 ms` 预压缩内存快照服务设计。
- **[前期方案对比与融合调研报告](./docs/CodeQuest_vs_CodeWilds_Fusion_Report.md)**：`CodeQuest` 与 `CodeWilds` 早期方案对比归档。

---

## 快速体验当前交互原型（纯静态 · 零依赖）

1. **模块化静态入口**：浏览器直接打开 [`index.html`](./index.html)（或执行 `python3 -m http.server 8420`）。
2. **单文件离线便携版**：浏览器直接打开 [`CodeQuest-Fusion-Standalone.html`](./CodeQuest-Fusion-Standalone.html)（修改代码后运行 `python3 scripts/bundle.py` 可重新打包）。

---

## 分支职责约定

- **`main` 分支**：仅存放纯粹的产品系统功能代码与设计文档，不包含任何部署环境配置或外部项目的庞大分析产物。
- **`pack/<project>-<version>` 孤儿数据分支**（规划落地中）：存放各目标开源代码库经离线静态分析后的结构化分片数据包（`CodeQuest Pack Format v1`），支持多分支并行分析与网页端秒级切换学习项目。