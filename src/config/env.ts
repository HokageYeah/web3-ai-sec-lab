import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

const VerificationModeSchema = z.enum(['mock', 'testnet', 'readonly-mainnet']);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3080),
  DATA_DIR: z.string().default('./data'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  CORS_ORIGINS: z.string().default('*'),

  AI_API_BASE_URL: z.string().default('https://api.deepseek.com/v1'),
  AI_API_KEY: z.string().default(''),
  AI_MODEL: z.string().default('deepseek-chat'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(20000),
  AI_TEMPERATURE: z.coerce.number().min(0).max(1).default(0.1),

  GITHUB_ALLOWED_REPOS: z.string().default(''),
  GITHUB_TOKEN: z.string().default(''),
  GITHUB_MAX_FILES_PER_REPO: z.coerce.number().int().min(1).max(200).default(40),
  LOCAL_SCAN_ALLOWED_PATHS: z.string().default('./datasets/benchmark-lab'),

  VERIFICATION_MODE: VerificationModeSchema.default('mock'),

  TRON_NETWORK: z.string().default('nile'),
  TRON_API_URL: z.string().default('https://nile.trongrid.io'),
  TRON_API_KEY: z.string().default(''),
  LEGACY_TRON_SERVICE_URL: z.string().default('http://127.0.0.1:2999'),

  EVM_NETWORK: z.string().default('sepolia'),
  EVM_RPC_URL: z.string().default('https://ethereum-sepolia-rpc.publicnode.com'),

  BINANCE_BASE_URL: z.string().default('https://testnet.binance.vision'),
  OKX_BASE_URL: z.string().default('https://www.okx.com'),
  OKX_SIMULATED_TRADING: z
    .string()
    .default('true')
    .transform((val) => val.toLowerCase() !== 'false')
});

export interface AppConfig {
  nodeEnv: 'development' | 'production' | 'test';
  host: string;
  port: number;
  dataDir: string;
  dbPath: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  corsOrigins: string[];
  ai: {
    baseUrl: string;
    apiKey: string;
    model: string;
    timeoutMs: number;
    temperature: number;
    enabled: boolean;
  };
  github: {
    allowedRepos: string[];
    token: string;
    maxFilesPerRepo: number;
  };
  localScanAllowedPaths: string[];
  verificationMode: z.infer<typeof VerificationModeSchema>;
  tron: {
    network: string;
    apiUrl: string;
    apiKey: string;
    legacyServiceUrl: string;
  };
  evm: {
    network: string;
    rpcUrl: string;
  };
  binance: {
    baseUrl: string;
  };
  okx: {
    baseUrl: string;
    simulatedTrading: boolean;
  };
}

function splitCsv(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function loadConfig(envSource: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = EnvSchema.parse(envSource);
  const resolvedDataDir = path.resolve(process.cwd(), parsed.DATA_DIR);

  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    dataDir: resolvedDataDir,
    dbPath: path.join(resolvedDataDir, 'web3-ai-sec-lab.sqlite'),
    logLevel: parsed.LOG_LEVEL,
    corsOrigins: splitCsv(parsed.CORS_ORIGINS),
    ai: {
      baseUrl: parsed.AI_API_BASE_URL.replace(/\/+$/, ''),
      apiKey: parsed.AI_API_KEY.trim(),
      model: parsed.AI_MODEL,
      timeoutMs: parsed.AI_TIMEOUT_MS,
      temperature: parsed.AI_TEMPERATURE,
      enabled: parsed.AI_API_KEY.trim().length > 0
    },
    github: {
      allowedRepos: splitCsv(parsed.GITHUB_ALLOWED_REPOS).map((r) => r.toLowerCase()),
      token: parsed.GITHUB_TOKEN.trim(),
      maxFilesPerRepo: parsed.GITHUB_MAX_FILES_PER_REPO
    },
    localScanAllowedPaths: splitCsv(parsed.LOCAL_SCAN_ALLOWED_PATHS).map((p) =>
      path.resolve(process.cwd(), p)
    ),
    verificationMode: parsed.VERIFICATION_MODE,
    tron: {
      network: parsed.TRON_NETWORK,
      apiUrl: parsed.TRON_API_URL.replace(/\/+$/, ''),
      apiKey: parsed.TRON_API_KEY.trim(),
      legacyServiceUrl: parsed.LEGACY_TRON_SERVICE_URL.replace(/\/+$/, '')
    },
    evm: {
      network: parsed.EVM_NETWORK,
      rpcUrl: parsed.EVM_RPC_URL
    },
    binance: {
      baseUrl: parsed.BINANCE_BASE_URL.replace(/\/+$/, '')
    },
    okx: {
      baseUrl: parsed.OKX_BASE_URL.replace(/\/+$/, ''),
      simulatedTrading: parsed.OKX_SIMULATED_TRADING
    }
  };
}
