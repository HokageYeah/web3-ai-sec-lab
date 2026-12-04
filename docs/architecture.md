# 系统架构设计文档（`web3-ai-sec-lab`）

## 1. 分层架构设计

本平台严格按照职责划分为六个解耦层级：**情报采集层 → 正则基线层 → 零信任脱敏与熵分析层 → AI 语义分类层 → 多目标只读核验层 → 存储评测与展示层**。

1. **上游采集层（`scanners/*`）**
   - 负责从不同数据源读取代码与配置文件，输出标准化的 `ScannedDocument[]`。
   - 强制执行授权边界（`benchmark-lab` 模拟靶场、`LOCAL_SCAN_ALLOWED_PATHS` 本地白名单、`GITHUB_ALLOWED_REPOS` 自有仓库白名单）。
2. **正则基线提取层（`src/ai/regex-baseline.ts`）**
   - 采用高召回率正则 + BIP-39 校验和提取内存态的 `RawSecretCandidate[]`。
   - 在学术实验中作为“传统正则基线（Control Group）”，用于量化对比引入 AI 语义层后的误报下降幅度。
3. **零信任脱敏与熵分析闸门（`src/utils/redact.ts`、`src/utils/entropy.ts`）**
   - 在进入 AI 和数据库前，第一时间生成 `fingerprint = sha256(rawSecret)`、`maskedPreview` 与剥离原密钥的 `redactedContext`。
   - 计算香农熵、归一化熵值、字符集类型，并匹配已知公开测试向量（Hardhat / Foundry / Ganache / BIP-39 官方示例）。
4. **AI 语义分类层（`src/ai/semantic-classifier.ts`）**
   - **仅接收脱敏后的元信息、熵值特征与脱敏代码上下文**，绝不向外部大模型接口传输明文私钥或 Secret。
   - 支持所有云端 OpenAI 兼容 `/chat/completions` 接口（如 DeepSeek、OpenAI、Gemini 兼容网关），使用 Zod 严格校验结构化 JSON 输出。
   - 当未配置 `AI_API_KEY` 或网络异常时，自动平滑降级为本地确定性语义启发式引擎，确保离线与 CI 环境开箱可跑。
5. **下游多目标只读核验层（`chains/`、`exchanges/`）**
   - 仅对**未被 AI 拦截为 `false_positive`** 的高置信候选触发核验，大幅降低无效 RPC 与交易所 API 调用开销。
   - 支持三种运行模式：`mock`（学术演示与可复现基准）、`testnet`（测试网与交易所模拟盘真实只读查询）、`readonly-mainnet`（自有资产只读自检）。
6. **持久化、学术评测与展示层（`src/storage/db.ts`、`src/ai/evaluator.ts`、`web/index.html`）**
   - 使用 SQLite（WAL 模式）保存任务与脱敏发现明细。
   - 自动计算混淆矩阵（TP / FP / TN / FN）、精确率（Precision）、召回率（Recall）、F1、误报率（FPR）与误报下降率。
   - 支持一键导出脱敏 CSV / JSON 报表，便于直接用于学术论文制表或数据分析。

---

## 2. 关于目录划分：为什么 `tron` 在 `chains/tron/` 而不在 `exchanges/`？

这是清晰的领域分层与模块隔离设计：

1. **领域归属不同（公链 ≠ 交易所）**：
   - `exchanges/` 专门存放**中心化交易所（CEX）**适配器（如 `binance/`、`okx/`，未来可扩展 `bybit/`、`gate/`）。它们的凭证形态是 `API_KEY + SECRET_KEY (+ PASSPHRASE)`，通过 HMAC 签名调用交易所 REST API 核验账户余额与交易/提现权限。
   - **TRON（波场）** 与 **ETH / BSC（EVM）**、**BTC**、**Solana** 一样属于**底层公链（Chain）**，凭证形态是助记词或 64 位私钥，需要本地椭圆曲线派生地址再查链上余额，因此统一归入 `chains/tron/`，与 `chains/evm/` 对齐。
2. **双层隔离（主适配器 + 独立子项目）**：
   - `chains/tron/index.ts` + `chains/tron/module.manifest.json` 是主平台 TypeScript ESM 标准只读核验器（BIP-44 `m/44'/195'/0'/0/0` 派生 + TronGrid 只读查询 + HTTP 状态聚合）。
   - `chains/tron/standalone/` 完整无改动保留了原外部 TRON 独立子项目（CommonJS + `ethers@5.4` + `tronweb@5.3.3` + 端口 `2999`），通过 `tsconfig.json`、`.gitignore` 与 `.dockerignore` 与主构建隔离，可独立启动运行并被主看板自动聚合状态。

---

## 3. REST API 接口规范（`src/server/app.ts`）

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| `GET` | `/health` | 云端存活与就绪探针（返回运行模式、AI 状态、运行时长） |
| `GET` | `/api/config/public` | 非敏感运行配置与当前白名单摘要 |
| `GET` | `/api/modules` | 返回已注册的全部模块 `ModuleManifest` 列表 |
| `GET` | `/api/overview` | 控制台总览 KPI、最新学术评测指标及独立 `tron/` 服务状态 |
| `GET` | `/api/bridges/tron-legacy` | 单独查询独立 `tron/` 服务（`:2999`）在线状态与统计数 |
| `POST` | `/api/scans` | 触发扫描任务：`{ sourceType, target?, verificationMode?, useCloudAi? }` |
| `GET` | `/api/jobs` | 获取最近扫描任务列表 |
| `GET` | `/api/jobs/:id` | 获取单个任务详情及对应的脱敏发现列表 |
| `GET` | `/api/findings` | 按条件筛选发现记录（支持 `jobId`、`verdict`、`riskLevel`、`secretType`、`limit`） |
| `GET` | `/api/export` | 导出脱敏学术报表（`?format=csv` 或 `?format=json`，可选 `&jobId=`） |

---

## 4. 云端服务器部署拓扑

- **容器镜像**：`Dockerfile` 采用多阶段 `node:20-slim` 构建，最终以非 root 用户 `appuser` 运行编译产物 `dist/src/server/index.js`。
- **数据卷持久化**：`docker-compose.yml` 将命名卷 `lab_data` 挂载至 `/app/data`，持久化保存 `web3-ai-sec-lab.sqlite`。
- **生产安全加固**：内置 `helmet` 安全响应头、可配置 `CORS_ORIGINS` 及 `SIGINT`/`SIGTERM` 优雅停机关闭数据库连接。公网部署时建议前置 Nginx / Caddy 启用 HTTPS 与访问鉴权。
