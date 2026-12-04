const { ethers } = require("ethers");
const TronWeb = require('tronweb');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const express = require('express');

// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 前往https://www.trongrid.io/dashboard    申请API Key
// 从环境变量或项目根目录 .env 读取 TronGrid API Key（支持逗号分隔多个 Key 轮询，严禁硬编码到源码）
function loadTronApiKeys() {
  let raw = (process.env.TRON_API_KEYS || process.env.TRON_API_KEY || '').trim();
  if (!raw) {
    const envFiles = [
      path.join(__dirname, '.env'),
      path.resolve(__dirname, '../../../.env')
    ];
    for (const file of envFiles) {
      if (!fs.existsSync(file)) continue;
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      const envMap = {};
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
        if (val) envMap[key] = val;
      }
      raw = envMap.TRON_API_KEYS || envMap.TRON_API_KEY || '';
      if (raw) break;
    }
  }
  return raw.split(',').map((k) => k.trim()).filter(Boolean);
}

const apiKeys = loadTronApiKeys();
const userAgents = [
  // Chrome 桌面版 (15条)
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 11.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36',

  // Firefox 桌面版 (10条)
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:122.0) Gecko/20100101 Firefox/122.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0',
  'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0',

  // Safari 桌面版 (5条)
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',

  // Edge 浏览器 (5条)
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',

  // 移动设备 - iOS (7条)
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',

  // 移动设备 - Android (8条)
  'Mozilla/5.0 (Linux; Android 13; SM-G998B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36',

  // 其他浏览器 (5条)
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0',
  'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
];

class TronWalletGenerator {
  constructor(options = {}) {
    // 初始化配置
    this.config = {
      apiUrl: options.apiUrl || 'https://api.trongrid.io/v1/accounts/', // TRON API地址
      port: options.port || 2999, // 服务器端口
      pollIntervalMs: Number(process.env.TRON_POLL_INTERVAL_MS) || 1500, // 礼貌请求间隔（默认 1.5 秒）
      savePath: options.savePath || path.join(__dirname, 'wallets.json'), // 钱包保存路径
      statsPath: options.statsPath || path.join(__dirname, 'stats.json') // 统计信息保存路径
    };
    this.backoffMs = 0;

    // 初始化TronWeb实例
    this.tronWeb = new TronWeb({ fullHost: 'https://api.trongrid.io' });

    // 初始化统计信息
    this.stats = {
      totalGenerated: 0, // 总共生成的钱包数量
      totalWithBalance: 0, // 有余额的钱包数量
      startTime: new Date().toISOString(), // 开始时间
      lastActivity: null // 最后活动时间
    };

    // 初始化文件
    this.initializeFiles();

    // 启动API服务器
    this.app = express();
    this.app.use(express.static(path.join('web')));
    this.setupAPI();

    // 如果有API密钥，开始运行生成器
    if (apiKeys.length > 0) {
      this.run();
    }
  }

  // 初始化文件
  initializeFiles() {
    // 创建钱包文件（如果不存在）
    if (!fs.existsSync(this.config.savePath)) {
      fs.writeFileSync(this.config.savePath, JSON.stringify([], null, 2));
    }

    // 创建统计文件（如果不存在）
    if (!fs.existsSync(this.config.statsPath)) {
      fs.writeFileSync(this.config.statsPath, JSON.stringify(this.stats, null, 2));
    } else {
      // 如果存在则读取现有统计信息
      this.stats = JSON.parse(fs.readFileSync(this.config.statsPath));
    }
  }

  // 保存钱包信息
  async save({ address, privateKey, mnemonic }) {
    try {
      // 读取现有钱包
      const wallets = JSON.parse(fs.readFileSync(this.config.savePath));

      // 添加新钱包
      wallets.push({
        address,
        privateKey,
        mnemonic,
        timestamp: new Date().toISOString() // 添加时间戳
      });

      // 写回文件
      fs.writeFileSync(this.config.savePath, JSON.stringify(wallets, null, 2));

      // 更新统计信息
      this.stats.totalWithBalance++;
      this.stats.lastActivity = new Date().toISOString();
      this.updateStats();

      console.log(`💰 发现有钱包余额: ${address}`);
    } catch (error) {
      console.error('保存钱包出错:', error);
    }
  }

  // 更新统计信息
  updateStats() {
    this.stats.totalGenerated++;
    fs.writeFileSync(this.config.statsPath, JSON.stringify(this.stats, null, 2));
  }

  // 设置API路由
  setupAPI() {
    // 获取统计信息
    this.app.get('/stats', (req, res) => {
      res.json({
        ...this.stats,
        runningTime: this.getRunningTime() // 计算运行时间
      });
    });

    // 获取钱包列表
    this.app.get('/wallets', (req, res) => {
      try {
        const wallets = JSON.parse(fs.readFileSync(this.config.savePath));
        res.json({
          count: wallets.length,
          wallets: wallets
        });
      } catch (error) {
        res.status(500).json({ error: '无法读取钱包文件' });
      }
    });

    // 启动服务器
    this.app.listen(this.config.port, () => {
      if (apiKeys.length <= 0) {
        console.log('未检测到 TronGrid API Key，请在项目根目录 .env 中配置 TRON_API_KEY 或 TRON_API_KEYS');
        console.log('配置成功后重启服务');
      } else {
        console.log(`API服务器运行在端口 ${this.config.port}`);
        console.log(`前端网页http://localhost:${this.config.port}`);
      }
    });
  }

  // 计算运行时间
  getRunningTime() {
    const start = new Date(this.stats.startTime);
    const now = new Date();
    const diff = now - start;

    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    return `${hours}小时 ${minutes}分钟 ${seconds}秒`;
  }

  // 生成钱包
  generateWallet() {
    return new Promise((resolve, reject) => {
      try {
        // 生成助记词
        const mnemonic = ethers.utils.entropyToMnemonic(ethers.utils.randomBytes(16));
        // 从助记词生成HD节点
        const hdNode = ethers.utils.HDNode.fromMnemonic(mnemonic);
        // 派生钱包路径
        const wallet = hdNode.derivePath(`m/44'/195'/0'/0/0`);
        // 将地址转换为16进制
        const hexAddress = "41" + wallet.address.substring(2);
        // 将16进制地址转换为TRON地址
        const tronAddress = this.tronWeb.address.fromHex(hexAddress);
        // 将私钥转换为16进制
        const privateKey = wallet.privateKey.substring(2);
        // 返回钱包信息
        resolve({ address: tronAddress, privateKey, mnemonic });
      } catch (error) {
        reject(error);
      }
    });
  }

  // 检查USDT余额
  async checkUSDTBalance({ address, privateKey, mnemonic }) {
    const randomApiKey = apiKeys[Math.floor(Math.random() * apiKeys.length)];
    const startedAt = Date.now();

    try {
      // 使用规范 API 请求头（避免伪造浏览器 User-Agent 触发 OpenResty 网关 429 风控）
      const response = await axios({
        method: 'get',
        url: `${this.config.apiUrl}${address}`,
        timeout: 10000,
        headers: {
          'TRON-PRO-API-KEY': randomApiKey,
          'Accept': 'application/json',
          'User-Agent': 'web3-ai-sec-lab-tron-standalone/1.0'
        },
      });
      const res = response.data;
      const latencyMs = Date.now() - startedAt;

      // 请求成功，清空限流退避时间
      this.backoffMs = 0;

      // 如果账户有数据（有余额）
      const hasData = Array.isArray(res.data) && res.data.length !== 0;
      if (hasData) {
        await this.save({ address, privateKey, mnemonic });
      }
      return { ok: true, status: response.status, latencyMs, hasData, retryAfterMs: 0 };
    } catch (error) {
      const status = error.response?.status;
      const latencyMs = Date.now() - startedAt;
      const detail = error.response?.data
        ? (typeof error.response.data === 'string'
            ? error.response.data
            : JSON.stringify(error.response.data))
        : error.message;

      const ts = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      console.log(`[${ts}] FAIL [HTTP ${status || 'ERR'}, ${latencyMs}ms] | 地址: ${address} | ${detail}`);

      if (status === 401 || error.message.includes('401')) {
        console.log('TronGrid API Key 无效(401)，请检查项目根目录 .env 中的 TRON_API_KEY 配置');
        return { ok: false, retryAfterMs: 30000 };
      }

      if (status === 429) {
        const retryAfterHeader = Number(error.response?.headers?.['retry-after']);
        if (Number.isFinite(retryAfterHeader) && retryAfterHeader > 0) {
          this.backoffMs = retryAfterHeader * 1000;
        } else {
          this.backoffMs = this.backoffMs ? Math.min(this.backoffMs * 2, 120000) : 15000;
        }
        return { ok: false, retryAfterMs: this.backoffMs };
      }

      return { ok: false, retryAfterMs: 3000 };
    }
  }

  // 主运行循环
  async run() {
    console.log(`开始钱包生成器... (请求间隔 ${this.config.pollIntervalMs}ms)`);

    while (true) {
      try {
        // 生成钱包并检查余额
        const wallet = await this.generateWallet();
        const result = await this.checkUSDTBalance(wallet);

        if (result.ok) {
          this.updateStats();
          const ts = new Date().toLocaleTimeString('zh-CN', { hour12: false });
          console.log(
            `[${ts}] #${this.stats.totalGenerated} OK [HTTP ${result.status}, ${result.latencyMs}ms] | 地址: ${wallet.address} | 状态: ${result.hasData ? '检测到链上账户数据' : '未激活/无余额'} | 累计命中: ${this.stats.totalWithBalance}`
          );
          await new Promise(resolve => setTimeout(resolve, this.config.pollIntervalMs));
        } else if (result.retryAfterMs > 0) {
          console.log(`暂停请求 ${(result.retryAfterMs / 1000).toFixed(0)} 秒，等待 TronGrid 限流冷却...`);
          await new Promise(resolve => setTimeout(resolve, result.retryAfterMs));
        }
      } catch (error) {
        console.error('主循环出错:', error.message);
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
    }
  }
}

// 创建实例并运行
const generator = new TronWalletGenerator({
  port: 2999,
  savePath: './found_wallets.json', // 自定义钱包保存路径
  statsPath: './generator_stats.json' // 自定义统计信息保存路径
});