const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');
const chokidar = require('chokidar');
const { fileWatcherService } = require('./services/fileWatcher');
const { router } = require('./routes/api');

const PORT = process.env.PORT || 3001;
const CLAUDE_BASE_PATH = path.join(process.env.HOME, '.claude');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// WebSocket 连接管理
const clients = new Set();

wss.on('connection', (ws) => {
  clients.add(ws);
  console.log(`[WS] Client connected. Total: ${clients.size}`);

  // 发送初始数据给新客户端
  const initialState = fileWatcherService.getState();
  ws.send(JSON.stringify(initialState));

  ws.on('close', () => {
    clients.delete(ws);
    console.log(`[WS] Client disconnected. Total: ${clients.size}`);
  });

  ws.on('error', (err) => {
    console.error('[WS] Error:', err.message);
    clients.delete(ws);
  });
});

// 广播函数
function broadcast(data) {
  const message = JSON.stringify(data);
  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

// 静态文件服务
app.use(express.static(path.join(__dirname, '../public')));
app.use(express.json());

// API 路由
app.use('/api', router);

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 启动文件监控
fileWatcherService.start(CLAUDE_BASE_PATH, broadcast);

// 优雅关闭
process.on('SIGINT', () => {
  console.log('\n[Server] Shutting down...');
  fileWatcherService.stop();
  wss.close();
  server.close(() => {
    console.log('[Server] Goodbye!');
    process.exit(0);
  });
});

server.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║     Claude Agent Monitor Dashboard                       ║
╠══════════════════════════════════════════════════════════╣
║  🌐 Server:   http://localhost:${PORT}                       ║
║  📊 Monitor:  Watching ${CLAUDE_BASE_PATH.replace(process.env.HOME, '~')}    ║
║  🔌 WebSocket: ws://localhost:${PORT}                        ║
╚══════════════════════════════════════════════════════════╝
  `);
});
