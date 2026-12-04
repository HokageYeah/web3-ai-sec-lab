# CLAUDE.md — Claude Code 开发接手指南

请严格遵守 [AGENTS.md](./AGENTS.md)、[docs/architecture.md](./docs/architecture.md) 与 [docs/module-spec.md](./docs/module-spec.md) 中定义的全部工程规范、目录分层与安全红线。

## 每次改动的快速验证闭环

```bash
npm run typecheck && npm run build && npm test
```

## Claude Code 会话关键注意事项

1. **保护 `chains/tron/standalone/` 独立隔离**：不要修改 `chains/tron/standalone/` 内部逻辑，也不要将其纳入主 TS 编译或 Docker 镜像；主平台 TRON 核验与状态聚合统一在 `chains/tron/index.ts` 维护。
2. **零明文泄露铁律**：绝不落盘、打印、导出或向云端大模型发送原始私钥、助记词或交易所 Secret。改动后务必确认 `tests/pipeline.test.ts` 中的脱敏断言保持通过。
3. **严格白名单与只读核验**：保留 `GITHUB_ALLOWED_REPOS` 与 `LOCAL_SCAN_ALLOWED_PATHS` 校验；严禁向任何公链或交易所适配器添加写入、转账、下单或提币逻辑。
4. **模块化分层隔离**：中心化交易所统一放 `exchanges/<name>/`，公链统一放 `chains/<name>/`，扫描器统一放 `scanners/<name>/`，专题研究放 `modules/<name>/`，每个模块必须带 `module.manifest.json` 并在 `src/core/registry.ts` 注册。
5. **云端部署同步与中文文档**：新增依赖或环境变量时同步更新 `.env.example`、`src/config/env.ts`、`Dockerfile` 和 `docker-compose.yml`；仓库内所有说明与设计文档统一使用中文编写。
