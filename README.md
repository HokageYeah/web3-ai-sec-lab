# Web3 AI Security Lab (`web3-ai-sec-lab`)

> 模块化、可云端部署的 Web3 AI 安全研究与防御监测平台：覆盖**授权代码扫描 → 云端 AI 语义去噪 → 多链（TRON / EVM）与多交易所（Binance / OKX）只读核验 → SQLite 持久化与学术基准评测看板**。

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933)]()
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6)]()
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

---

## 1. 立项背景与安全边界

本项目源于 [docs/crypto_ai_security_context.md](./docs/crypto_ai_security_context.md) 的密码学与工程威胁评估结论：
* 纯随机碰撞私钥（路径一）在物理上不可行；量子计算反推公钥（路径二）尚未工程化；**真正高频发生的是围绕密钥泄露、弱熵与合约逻辑缺陷的工程风险（路径三）**。
* **硬性安全边界（详见 [SECURITY.md](./SECURITY.md)）**：
  1. **仅限授权目标**：支持内置脱敏模拟靶场、白名单本地目录（`LOCAL_SCAN_ALLOWED_PATHS`）与显式白名单自有 GitHub 仓库（`GITHUB_ALLOWED_REPOS`），拒绝扫描未授权第三方仓库。
  2. **强制脱敏指纹**：所有疑似私钥、助记词、交易所 Secret 仅在内存中完成派生/只读签名；**入库、日志、AI 请求、API 响应、CSV/JSON 导出及 Web 看板全程只保留 SHA-256 指纹与掩码**。
  3. **严格只读核验**：链上与交易所模块仅调用只读余额/权限接口，不包含任何转账、交易或提币代码。

---

## 2. 系统架构

```mermaid
flowchart LR
    A["scanners/github-scanner<br/>(模拟靶场 / 授权本地目录 / 白名单 GitHub 仓库)"] --> B["src/ai/regex-baseline<br/>正则 + BIP-39 候选初筛"]
    B --> C["src/utils/redact + entropy<br/>SHA-256 指纹 · 掩码 · 熵值分析"]
    C --> D["src/ai/semantic-classifier<br/>云端 OpenAI 兼容 LLM / 本地启发式降级"]
    D -- "过滤误报 (FP)" --> G["SQLite 持久化 & 学术评测<br/>Precision / Recall / F1 / FPR"]
    D -- "真实暴露 (TP / Uncertain)" --> E1["chains/tron<br/>(内含独立 standalone/ 子项目)"]
    D --> E2["chains/evm<br/>ETH / Sepolia / BSC"]
    D --> E3["exchanges/binance<br/>BN 只读余额与权限审计"]
    D --> E4["exchanges/okx<br/>OKX 只读资产与权限审计"]
    E1 & E2 & E3 & E4 --> G
    G --> H["Express REST API + 零构建 Web 看板<br/>(:3080 · CSV/JSON 导出)"]
```

---

## 3. 目录结构

```text
web3-ai-sec-lab/
├── AGENTS.md / CLAUDE.md          # Claude Code 与 Codex 交接开发规范
├── Dockerfile / docker-compose.yml# 云端服务器容器化部署配置
├── README.md / SECURITY.md        # 项目说明与安全合规策略
├── .env.example                   # 环境变量配置模板
├── docs/
│   ├── crypto_ai_security_context.md # 立项背景文档
│   ├── architecture.md            # 系统架构、数据流与 REST API 规范
│   └── module-spec.md             # 新增扫描器 / 公链 / 交易所插件接入指南
├── datasets/benchmark-lab/        # 12 样本标注靶场（6 真实格式 TP + 6 强干扰 FP）
├── scanners/github-scanner/       # 上游采集模块（靶场 / 本地白名单 / 自有 GitHub）
├── chains/
│   ├── evm/                       # EVM 链离线派生与只读 RPC 核验模块
│   └── tron/                      # TRON 链只读核验模块 + standalone/ 独立参考子项目
├── exchanges/binance/             # Binance (BN) 只读账户与权限风险核验模块
├── exchanges/okx/                 # OKX 只读账户与权限风险核验模块
├── src/
│   ├── config/                    # Zod 强类型环境变量校验
│   ├── schemas/                   # 全局统一领域契约与插件接口
│   ├── utils/                     # 强制脱敏、香农熵分析、纯加密 Base58Check
│   ├── ai/                        # 正则基线、云端 OpenAI 兼容分类器、F1 评测器
│   ├── storage/db.ts              # SQLite (WAL) 存储与 CSV/JSON 导出
│   ├── core/                      # 模块注册表与流水线编排引擎
│   ├── server/                    # Express 服务（/health、REST API、优雅停机）
│   └── cli/run-benchmark.ts       # 无头 CLI 基准实验运行器
├── web/index.html                 # 零构建现代单页 Web 监控控制台
└── tests/                         # Vitest 单元测试与端到端安全不变量测试
```

---

## 4. 快速开始（本地开发）

```bash
# 1. 安装依赖（Node.js >= 20）
npm install

# 2. 复制环境变量模板（默认 Mock + 本地启发式，无需填 Key 即可开箱跑通）
cp .env.example .env

# 3. 启动 Web 控制台与 REST API（默认 http://localhost:3080）
npm run dev

# 4. 或直接通过 CLI 跑一次 12 样本学术基准实验
npm run benchmark

# 5. 运行全套类型检查、构建与自动化测试
npm run typecheck
npm run build
npm test
```

### 对接云端 OpenAI 兼容 AI API（DeepSeek / OpenAI / Gemini）

编辑 `.env`：

```env
AI_API_BASE_URL=https://api.deepseek.com/v1
AI_API_KEY=sk-your-key
AI_MODEL=deepseek-chat
```

> **零信任设计**：发送给云端 AI 的仅包含文件路径、脱敏掩码（如 `0x7c85••••••••07a6`）、熵值特征与已剥离原文的代码上下文，**绝不向第三方大模型接口发送原始私钥或 Secret**。

---

## 5. 云端服务器部署（Docker Compose）

```bash
# 1. 在云端服务器克隆仓库并准备生产环境变量
cp .env.example .env
# 按需填写 AI_API_KEY、GITHUB_ALLOWED_REPOS、GITHUB_TOKEN、VERIFICATION_MODE 等

# 2. 构建并后台启动（含非 root 容器、SQLite 持久化卷与 /health 健康检查）
docker compose up -d --build

# 3. 检查运行状态与健康接口
docker compose ps
curl http://127.0.0.1:3080/health
```

生产环境建议在前端挂接 Nginx / Caddy 启用 HTTPS 与 Basic Auth / IP 白名单访问控制。

---

## 6. 与现有 `chains/tron/standalone/` 独立子项目的协同

* 原外部完整 TRON 仓库已无改动收编至 `chains/tron/standalone/`，与 `chains/tron/index.ts`（主平台标准只读核验模块）解耦共存，可随时通过 `cd chains/tron/standalone && npm install && npm start`（或根目录 `npm run start:tron-standalone`）在 `2999` 端口独立运行。
* 主服务启动后，`chains/tron/index.ts` 一方面直接承接主扫描流的 TRON HD 派生与只读余额核验，另一方面会自动探测 `LEGACY_TRON_SERVICE_URL`（默认 `http://127.0.0.1:2999`），在主看板顶部聚合展示独立 TRON 服务的实时状态。

---

## 7. 后续路线图（Phase 2+）

* `modules/contract-auditor/`：基于 AI Agent + Slither + Foundry/Anvil 的智能合约自动化审计（方案三）。
* `modules/entropy-lab/`：弱 PRNG / 脑钱包熵值安全验证与基准分析模块（方案二）。
* 更多独立模块扩展：`exchanges/bybit/`、`chains/solana/`、`chains/btc/`、`scanners/gitlab-scanner/`（遵循 [docs/module-spec.md](./docs/module-spec.md)）。
