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
const apiKeys = [

]; // 需要在此处添加TRONGRID的API密钥（建议利用不同账号生成多个）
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
      savePath: options.savePath || path.join(__dirname, 'wallets.json'), // 钱包保存路径
      statsPath: options.statsPath || path.join(__dirname, 'stats.json') // 统计信息保存路径
    };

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
        console.log('请配置apiKeys：行：8');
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
    // 随机选择API密钥和用户代理
    const randomApiKey = apiKeys[Math.floor(Math.random() * apiKeys.length)];
    const randomUserAgent = userAgents[Math.floor(Math.random() * userAgents.length)];

    try {
      // 调用TRON API查询账户信息
      const { data: res } = await axios({
        method: 'get',
        url: `${this.config.apiUrl}${address}`,
        headers: {
          'TRON-PRO-API-KEY': randomApiKey,
          'User-Agent': randomUserAgent
        },
      });

      // 如果账户有数据（有余额）
      if (res.data.length !== 0) {
        await this.save({ address, privateKey, mnemonic });
      }
    } catch (error) {
      console.log(`检查余额出错 ${address}: ${error.message}`);
      if (error.message.includes(401)) {
        console.log('请填写正确的API Key：行8');
      }

    }
  }

  // 主运行循环
  async run() {
    console.log('开始钱包生成器...');

    while (true) {
      try {
        // 生成钱包并检查余额
        const wallet = await this.generateWallet();
        await this.checkUSDTBalance(wallet);
        this.updateStats();

        // 限速，避免触发API限制
        await new Promise(resolve => setTimeout(resolve, 500));

        // 每生成3000个钱包打印一次进度
        if (this.stats.totalGenerated % 3000 === 0) {
          console.log(`已生成 ${this.stats.totalGenerated} 个钱包 | 发现 ${this.stats.totalWithBalance} 个有余额`);
        }
      } catch (error) {
        console.error('主循环出错:', error.message);
        // 出错时等待更长时间
        await new Promise(resolve => setTimeout(resolve, 2000));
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