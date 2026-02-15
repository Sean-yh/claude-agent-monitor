const fs = require('fs');
const path = require('path');
const chokidar = require('chokidar');

class FileWatcherService {
  constructor() {
    this.watcher = null;
    this.isRunning = false;
    this.lastEvents = [];
    this.maxEvents = 50;
    this.broadcast = null;
  }

  start(basePath, broadcastFn) {
    if (this.isRunning) {
      console.log('[FileWatcher] Already running');
      return;
    }

    console.log(`[FileWatcher] Starting on: ${basePath}`);

    this.broadcast = broadcastFn;

    // 初始化加载所有数据
    this.loadInitialData(basePath);

    // 设置文件监控
    this.watcher = chokidar.watch(basePath, {
      ignored: /node_modules|\.git/,
      persistent: true,
      ignoreInitial: true,
      depth: 5
    });

    this.watcher
      .on('add', (filePath) => this.handleEvent('add', filePath))
      .on('change', (filePath) => this.handleEvent('change', filePath))
      .on('unlink', (filePath) => this.handleEvent('unlink', filePath));

    this.isRunning = true;
    console.log('[FileWatcher] Started successfully');
  }

  // 获取当前状态（供新客户端使用）
  getState() {
    return {
      teams: this.teams || [],
      tasks: this.tasks || [],
      recentEvents: this.lastEvents,
      type: 'initial-load'
    };
  }

  // 广播到所有 WebSocket 客户端
  broadcast(data) {
    if (this.broadcast) {
      this.broadcast(data);
    }
  }

  handleEvent(type, filePath) {
    const event = {
      id: Date.now(),
      type,
      path: filePath,
      relativePath: path.relative(process.env.HOME, filePath),
      timestamp: new Date().toISOString(),
      category: this.categorizePath(filePath)
    };

    this.lastEvents.unshift(event);
    if (this.lastEvents.length > this.maxEvents) {
      this.lastEvents.pop();
    }

    console.log(`[FileWatcher] ${type}: ${event.relativePath}`);

    this.broadcast({ event, events: this.lastEvents, type: 'file-change' });
  }

  categorizePath(filePath) {
    if (filePath.includes('/teams/') && filePath.endsWith('config.json')) {
      return 'team-config';
    }
    if (filePath.includes('/teams/') && filePath.includes('/inboxes/')) {
      return 'inbox';
    }
    if (filePath.includes('/tasks/') && filePath.endsWith('.json')) {
      return 'task';
    }
    if (filePath.includes('/teams/') && filePath.endsWith('.lock')) {
      return 'lock';
    }
    return 'other';
  }

  loadInitialData(basePath) {
    const data = {
      teams: [],
      tasks: [],
      recentEvents: [],
      type: 'initial-load'
    };

    // 加载团队
    const teamsPath = path.join(basePath, 'teams');
    if (fs.existsSync(teamsPath)) {
      const teams = fs.readdirSync(teamsPath).filter(f => {
        const stat = fs.statSync(path.join(teamsPath, f));
        return stat.isDirectory();
      });

      data.teams = teams.map(teamName => {
        const configPath = path.join(teamsPath, teamName, 'config.json');
        const inboxesPath = path.join(teamsPath, teamName, 'inboxes');

        let config = null;
        let inboxes = {};

        try {
          if (fs.existsSync(configPath)) {
            config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
          }
          if (fs.existsSync(inboxesPath)) {
            const files = fs.readdirSync(inboxesPath).filter(f => f.endsWith('.json'));
            files.forEach(file => {
              try {
                inboxes[file.replace('.json', '')] = JSON.parse(
                  fs.readFileSync(path.join(inboxesPath, file), 'utf-8')
                );
              } catch (e) {
                inboxes[file.replace('.json', '')] = { error: 'Parse error' };
              }
            });
          }
        } catch (e) {
          console.error(`[FileWatcher] Error loading ${teamName}:`, e.message);
        }

        return {
          name: teamName,
          config,
          inboxes
        };
      });
    }

    // 保存数据
    this.teams = data.teams;

    // 加载任务
    const tasksPath = path.join(basePath, 'tasks');
    if (fs.existsSync(tasksPath)) {
      const taskGroups = fs.readdirSync(tasksPath).filter(f => {
        const stat = fs.statSync(path.join(tasksPath, f));
        return stat.isDirectory();
      });

      data.tasks = taskGroups.map(groupName => {
        const groupPath = path.join(tasksPath, groupName);
        const files = fs.readdirSync(groupPath).filter(f => f.endsWith('.json'));

        const tasks = files.map(file => {
          try {
            return JSON.parse(fs.readFileSync(path.join(groupPath, file), 'utf-8'));
          } catch (e) {
            return { id: file.replace('.json', ''), error: 'Parse error' };
          }
        });

        return { name: groupName, tasks };
      });
    }

    console.log(`[FileWatcher] Initial load: ${data.teams.length} teams, ${data.tasks.length} task groups`);

    // 保存任务数据
    this.tasks = data.tasks;

    // 广播初始数据
    this.broadcast(data);
  }

  stop() {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    this.isRunning = false;
    console.log('[FileWatcher] Stopped');
  }

  getRecentEvents(count = 20) {
    return this.lastEvents.slice(0, count);
  }
}

module.exports = { fileWatcherService: new FileWatcherService() };
