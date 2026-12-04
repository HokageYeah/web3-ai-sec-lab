# 模块扩展接入规范（`docs/module-spec.md`）

当后续需要为平台新增**上游扫描器**、**公链核验器**或**中心化交易所核验器**（例如 `exchanges/bybit/`、`chains/solana/`、`chains/btc/`、`scanners/gitlab-scanner/`）时，请统一遵循本规范。

---

## 1. 目录分层约定

| 模块类别 | 存放目录 | 实现接口 |
| :--- | :--- | :--- |
| 上游扫描采集器 | `scanners/<module-id>/` | `ScannerPlugin` |
| 公链只读核验器 | `chains/<module-id>/` | `VerifierPlugin` |
| 交易所只读核验器 | `exchanges/<module-id>/` | `VerifierPlugin` |
| 外部独立子项目隔离 | `<category>/<module-id>/standalone/` | 独立进程 + HTTP 状态聚合 |
| 专题安全研究模块 | `modules/<lab-id>/` | 自定义服务 + API 挂载 |

每个独立模块目录必须包含两个标准文件：
1. `module.manifest.json` — 声明式元数据，字段与 `src/schemas/types.ts` 中的 `ModuleManifest` 保持一致。
2. `index.ts` — 模块主实现，导出对应的适配器类。

---

## 2. `module.manifest.json` 标准模板

以新增 Bybit 交易所模块（`exchanges/bybit/module.manifest.json`）为例：

```json
{
  "id": "bybit-exchange",
  "name": "Bybit 只读 API 核验器",
  "category": "exchange",
  "version": "1.0.0",
  "description": "严格只读的 Bybit 测试网/主网 API 密钥活性、账户余额与权限范围审计模块。",
  "readOnly": true,
  "supportedSecretTypes": ["generic_hex_secret"],
  "capabilities": [
    "hmac-sha256-readonly-auth",
    "api-key-permission-audit"
  ]
}
```

---

## 3. 新增 `VerifierPlugin` 的标准开发流程

1. 在 `src/schemas/types.ts` 中按需补充新的 `SecretType` 或 `VerifierTarget` 联合类型成员。
2. 在 `src/ai/regex-baseline.ts` 中补充对应的候选提取正则规则。
3. 在 `<category>/<module-id>/index.ts` 中实现 `supports(secretType)` 与 `verify(candidate, mode)`：
   - 必须完整支持 `mode === 'mock'`（无外网依赖、确定性返回，保证学术基准与离线 CI 可复现）。
   - 在 `testnet` 与 `readonly-mainnet` 模式下，**仅允许调用只读 RPC 或只读账户/权限 API**。
   - 严禁在 `VerificationResult.metadata` 或 `errorMessage` 中回显任何明文私钥或 API Secret。
4. 在 `src/core/registry.ts` 中实例化并注册新适配器。
5. 在 `tests/verifiers.test.ts` 中补充签名/派生与 Mock 核验单元测试，并在 `datasets/benchmark-lab/samples.json` 中补充合成测试样本。

---

## 4. 合并前自检清单

- [ ] `module.manifest.json` 中已明确声明 `"readOnly": true`
- [ ] 新增环境变量已同步写入 `.env.example` 与 `src/config/env.ts`
- [ ] `npm run typecheck` 通过（零报错）
- [ ] `npm run build` 编译通过
- [ ] `npm test` 全部通过（含脱敏安全不变量断言）
- [ ] `AGENTS.md`、`docs/architecture.md` 与 `README.md` 已同步更新（全部使用中文）
