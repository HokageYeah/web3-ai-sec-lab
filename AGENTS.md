# AGENTS.md — AI 编程助手交接与开发规范（Codex / Claude Code / Antigravity）

本仓库专为多 AI Agent 无缝接力开发而设计。在修改任何代码或扩展新模块之前，请先完整阅读本文档。

---

## 1. 项目定位与不可违背的安全红线

`web3-ai-sec-lab` 是一个**防御型 Web3 安全与学术研究平台**（技术栈：Node.js 20+、TypeScript ESM、SQLite、Express、Docker）。

**以下四条为硬性架构不变量，任何后续迭代都绝不能破坏：**

1. **严禁持久化、打印日志、导出或向外部大模型发送明文敏感凭证。**
   - `RawSecretCandidate`（原始候选密钥）只允许在内存中用于当次派生或只读签名核验。
   - 在调用 `SemanticClassifier`（AI 分类器）、`LabDatabase.insertFinding()`（SQLite 入库）、REST API 响应以及 CSV/JSON 导出前，必须强制经过 `src/utils/redact.ts` 的 `buildRedactedSecret()` 与 `redactContextSnippet()` 脱敏处理（只保留 SHA-256 指纹与掩码）。
2. **所有扫描器必须强制执行目标白名单。**
   - `scanners/github-scanner/index.ts` 只允许扫描 `benchmark-lab`（内置模拟靶场）、白名单本地路径（`LOCAL_SCAN_ALLOWED_PATHS`）或显式配置在 `GITHUB_ALLOWED_REPOS` 中的自有/授权 GitHub 仓库。严禁添加无范围限制的全网第三方仓库爬取逻辑。
3. **所有公链与交易所核验适配器必须保持严格只读（Read-Only）。**
   - 仅允许查询余额、Nonce、Token 持仓与 API 权限范围；严禁添加任何交易签名广播、下单、提币或资金划转逻辑。
4. **保持 `chains/tron/standalone/` 内部逻辑原封不动。**
   - `chains/tron/standalone/` 是从外部引入并按目录统一要求收编进 `chains/tron/` 的独立参考子项目（CommonJS + `ethers@5.4` + 端口 `2999`）。不要破坏其内部文件或将其混入主 TypeScript 编译/Docker 镜像；主平台的 TRON 能力接入与状态聚合统一由 `chains/tron/index.ts` 完成。

---

## 2. 权威目录索引

- `src/config/env.ts` — 基于 Zod 的强类型环境变量加载与校验（`loadConfig()`）。
- `src/schemas/types.ts` — 全局共享的 TypeScript 接口、Zod Schema 与插件契约（`ScannerPlugin`、`VerifierPlugin`、`ModuleManifest`）。
- `src/utils/redact.ts` — 强制 SHA-256 指纹生成、密钥掩码与上下文脱敏工具。
- `src/utils/entropy.ts` — 香农熵计算与已知公开测试集指纹识别（Hardhat / Foundry / BIP-39 官方向量）。
- `src/utils/base58.ts` — 零外部依赖的纯加密 Base58Check 编码器（`evmAddressToTronBase58`）。
- `src/ai/regex-baseline.ts` — 高召回正则 / BIP-39 候选提取器（用于学术评测中的“纯正则基线”）。
- `src/ai/semantic-classifier.ts` — 云端 OpenAI 兼容 LLM 语义分类器 + 本地确定性启发式降级引擎。
- `src/ai/evaluator.ts` — Precision / Recall / F1 / FPR 及误报下降率对比评测计算器。
- `src/storage/db.ts` — SQLite（`better-sqlite3`，WAL 模式）持久化与脱敏 CSV/JSON 导出。
- `src/core/registry.ts` — 中央插件注册表，统一装配扫描器、公链与交易所模块。
- `src/core/orchestrator.ts` — 端到端主流水线编排（采集 → 脱敏与熵分析 → AI 分类 → 只读核验 → 入库评测）。
- `src/server/app.ts` 与 `src/server/index.ts` — Express REST API、`/health` 探针、静态 `web/` 托管与优雅停机。
- `scanners/github-scanner/` — 上游扫描采集模块 + `module.manifest.json`。
- `chains/evm/` — EVM 公链只读核验模块 + `module.manifest.json`。
- `chains/tron/` — TRON 公链只读核验模块 + `module.manifest.json` + 独立的 `standalone/` 子项目（原外部 `tron/`）。
- `exchanges/binance/` 与 `exchanges/okx/` — 中心化交易所（CEX）只读核验模块 + `module.manifest.json`。
- `web/index.html` — 零前端构建的单页 Web 监控控制台。
- `datasets/benchmark-lab/samples.json` — 人工标注的合成学术评测样本库。

---

## 3. 必备研发与验证命令

```bash
npm run typecheck   # 严格 TypeScript 类型检查（tsc --noEmit）
npm run build       # 编译生产产物到 dist/
npm test            # 运行 Vitest 单元测试与端到端安全不变量测试
npm run benchmark   # 运行无头 12 样本学术基准对比实验
npm run dev         # 启动本地监听开发服务器（默认端口 :3080）
```

每次完成代码改动后，**必须执行 `npm run typecheck && npm run build && npm test` 确认全部通过**。

---

## 4. 新增模块的标准步骤（交易所 / 公链 / 扫描器）

完整模板见 `docs/module-spec.md`，核心步骤如下：
1. 按角色建立独立目录：中心化交易所放 `exchanges/<name>/`，公链放 `chains/<name>/`，上游扫描器放 `scanners/<name>/`。
2. 在模块目录内创建 `module.manifest.json`（必须声明 `"readOnly": true`）和实现 `VerifierPlugin` / `ScannerPlugin` 的 `index.ts`。
3. 如需新环境变量，同步更新 `.env.example` 与 `src/config/env.ts`（以及云端 `docker-compose.yml` 如有需要）。
4. 在 `src/core/registry.ts` 中注册新模块。
5. 在 `datasets/benchmark-lab/samples.json` 中补充合成测试样本，并在 `tests/` 中补充单元测试。
6. 同步更新 `docs/architecture.md` 与 `README.md`。

---

## 5. 第二阶段（Phase 2）规划方向

- `modules/contract-auditor/`：基于 AI Agent + Slither + Foundry/Anvil 的智能合约自动化审计流水线（方案三）。
- `modules/entropy-lab/`：弱随机数（PRNG）/ 脑钱包熵值安全研究与评分基准（方案二）。
- 更多独立插件适配器：`exchanges/bybit/`、`chains/solana/`、`chains/btc/`、`scanners/gitlab-scanner/`。
