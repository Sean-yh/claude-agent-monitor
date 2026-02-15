const express = require('express');
const path = require('path');
const fs = require('fs');

const router = express.Router();

// 获取所有团队信息
router.get('/teams', (req, res) => {
  const basePath = path.join(process.env.HOME, '.claude');
  const teamsPath = path.join(basePath, 'teams');

  if (!fs.existsSync(teamsPath)) {
    return res.json({ teams: [], tasks: [] });
  }

  const teams = fs.readdirSync(teamsPath).filter(f => {
    const stat = fs.statSync(path.join(teamsPath, f));
    return stat.isDirectory();
  });

  const result = teams.map(teamName => {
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
            inboxes[file.replace('.json', '')] = { error: 'Parse error', raw: file };
          }
        });
      }
    } catch (e) {
      console.error(`Error loading ${teamName}:`, e.message);
    }

    return { name: teamName, config, inboxes };
  });

  res.json({ teams: result });
});

// 获取所有任务
router.get('/tasks', (req, res) => {
  const basePath = path.join(process.env.HOME, '.claude');
  const tasksPath = path.join(basePath, 'tasks');

  if (!fs.existsSync(tasksPath)) {
    return res.json([]);
  }

  const taskGroups = fs.readdirSync(tasksPath).filter(f => {
    const stat = fs.statSync(path.join(tasksPath, f));
    return stat.isDirectory();
  });

  const result = taskGroups.map(groupName => {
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

  res.json(result);
});

// 获取特定团队的 inbox 消息
router.get('/teams/:teamName/inboxes', (req, res) => {
  const { teamName } = req.params;
  const basePath = path.join(process.env.HOME, '.claude');
  const inboxesPath = path.join(basePath, 'teams', teamName, 'inboxes');

  if (!fs.existsSync(inboxesPath)) {
    return res.json({});
  }

  const files = fs.readdirSync(inboxesPath).filter(f => f.endsWith('.json'));
  const inboxes = {};

  files.forEach(file => {
    try {
      inboxes[file.replace('.json', '')] = JSON.parse(
        fs.readFileSync(path.join(inboxesPath, file), 'utf-8')
      );
    } catch (e) {
      inboxes[file.replace('.json', '')] = { error: 'Parse error' };
    }
  });

  res.json(inboxes);
});

// 获取特定团队的 config
router.get('/teams/:teamName/config', (req, res) => {
  const { teamName } = req.params;
  const basePath = path.join(process.env.HOME, '.claude');
  const configPath = path.join(basePath, 'teams', teamName, 'config.json');

  if (!fs.existsSync(configPath)) {
    return res.status(404).json({ error: 'Team not found' });
  }

  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    res.json(config);
  } catch (e) {
    res.status(500).json({ error: 'Failed to parse config' });
  }
});

// 获取原始文件内容
router.get('/file', (req, res) => {
  const { path: filePath } = req.query;

  if (!filePath) {
    return res.status(400).json({ error: 'Missing path parameter' });
  }

  const fullPath = filePath.startsWith('/')
    ? filePath
    : path.join(process.env.HOME, '.claude', filePath);

  if (!fullPath.startsWith(path.join(process.env.HOME, '.claude'))) {
    return res.status(403).json({ error: 'Access denied' });
  }

  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  try {
    const content = fs.readFileSync(fullPath, 'utf-8');

    // 如果是 JSON，尝试格式化
    if (filePath.endsWith('.json')) {
      try {
        return res.json(JSON.parse(content));
      } catch {
        return res.send(content);
      }
    }

    res.send(content);
  } catch (e) {
    res.status(500).json({ error: 'Failed to read file' });
  }
});

// 健康检查
router.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

module.exports = { router };
