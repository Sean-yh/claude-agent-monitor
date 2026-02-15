class ClaudeMonitor {
  constructor() {
    this.ws = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.reconnectDelay = 1000;
    this.events = [];
    this.maxEvents = 50;
    this.teams = [];
    this.selectedTeam = null;
    this.selectedMember = null;
    this.colors = ['blue', 'green', 'purple', 'yellow', 'orange', 'cyan'];

    this.init();
  }

  init() {
    this.initTabs();
    this.connectWebSocket();
    this.loadInitialData();
  }

  initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));
        btn.classList.add('active');
        const tabId = btn.dataset.tab;
        document.getElementById(`${tabId}-panel`).classList.remove('hidden');
      });
    });
  }

  connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${protocol}//${window.location.host}`);

    this.ws.onopen = () => {
      console.log('[WS] Connected');
      this.updateConnectionStatus(true);
      this.reconnectAttempts = 0;
    };

    this.ws.onclose = () => {
      console.log('[WS] Disconnected');
      this.updateConnectionStatus(false);
      this.scheduleReconnect();
    };

    this.ws.onerror = (error) => {
      console.error('[WS] Error:', error);
      this.updateConnectionStatus(false);
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        this.handleMessage(data);
      } catch (e) {
        console.error('[WS] Parse error:', e);
      }
    };
  }

  scheduleReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.log('[WS] Max reconnect attempts reached');
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(1.5, this.reconnectAttempts - 1);

    console.log(`[WS] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
    setTimeout(() => this.connectWebSocket(), delay);
  }

  updateConnectionStatus(connected) {
    const statusEl = document.getElementById('connection-status');
    if (connected) {
      statusEl.className = 'connection-status connected';
      statusEl.textContent = 'Connected';
    } else {
      statusEl.className = 'connection-status disconnected';
      statusEl.textContent = 'Disconnected';
    }
  }

  async loadInitialData() {
    try {
      const res = await fetch('/api/teams');
      const data = await res.json();
      this.teams = data.teams || [];
      this.renderTeamsList();
    } catch (error) {
      console.error('Failed to load initial data:', error);
    }
  }

  handleMessage(data) {
    switch (data.type) {
      case 'initial-load':
        this.teams = data.teams || [];
        this.events = data.recentEvents || [];
        this.renderTeamsList();
        this.renderEvents();
        break;

      case 'file-change':
        if (data.event) {
          this.addEvent(data.event);
        }
        if (data.events) {
          this.events = data.events;
        }
        if (data.teams) {
          this.teams = data.teams;
          this.renderTeamsList();
        }
        break;
    }
  }

  renderTeamsList() {
    const list = document.getElementById('teams-list');
    const count = document.getElementById('teams-count');
    const countBadge = document.getElementById('teams-count-badge');

    count.textContent = this.teams.length;
    countBadge.textContent = this.teams.length;

    if (this.teams.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">👥</div>
          <div>No teams found</div>
        </div>
      `;
      return;
    }

    list.innerHTML = this.teams.map((team, idx) => {
      const config = team.config || {};
      const members = config.members || [];
      const isExpanded = this.selectedTeam === team.name;

      return `
        <div class="team-item ${isExpanded ? 'expanded' : ''}" data-team="${team.name}">
          <button class="team-header-btn" onclick="monitor.toggleTeam('${team.name}')">
            <span class="expand-icon">▶</span>
            <span class="team-name-display">${config.name || team.name}</span>
            <span class="team-members-count">${members.length}</span>
          </button>
          <div class="team-members-list">
            ${members.map((member, mIdx) => {
              const color = this.getMemberColor(member.name || member.agentId);
              const isSelected = this.selectedTeam === team.name &&
                                 this.selectedMember === (member.name || member.agentId);
              return `
                <div class="member-item ${isSelected ? 'selected' : ''}"
                     data-team="${team.name}"
                     data-member="${member.name || member.agentId}"
                     onclick="monitor.selectMember('${team.name}', '${member.name || member.agentId}')">
                  <span class="member-dot ${color}"></span>
                  <span class="member-name">${member.name || member.agentId}</span>
                  <span class="member-badge">${member.backendType || 'in-process'}</span>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');
  }

  toggleTeam(teamName) {
    if (this.selectedTeam === teamName) {
      // Collapse if already expanded
      this.selectedTeam = null;
      this.selectedMember = null;
    } else {
      this.selectedTeam = teamName;
      this.selectedMember = null;
    }
    this.renderTeamsList();
    this.renderTeamDetail();

    // Also render messages for this team
    const team = this.teams.find(t => t.name === teamName);
    if (team) {
      this.renderInboxMessages(team);
    }
  }

  selectMember(teamName, memberName) {
    event.stopPropagation();
    this.selectedTeam = teamName;
    this.selectedMember = memberName;
    this.renderTeamsList();
    this.renderTeamDetail();
  }

  renderTeamDetail() {
    const detail = document.getElementById('team-detail');

    if (!this.selectedTeam) {
      detail.innerHTML = `
        <div class="detail-placeholder">
          <div class="empty-icon">👈</div>
          <div class="empty-title">Select a team</div>
          <div>Click on a team to view details</div>
        </div>
      `;
      return;
    }

    const team = this.teams.find(t => t.name === this.selectedTeam);
    if (!team) return;

    const config = team.config || {};
    const members = config.members || [];

    if (this.selectedMember) {
      // Show specific member detail
      const member = members.find(m => (m.name || m.agentId) === this.selectedMember);
      if (member) {
        this.renderMemberDetail(member, config.name || team.name);
        return;
      }
    }

    // Show team overview
    const createdAt = new Date(config.createdAt).toLocaleString();

    detail.innerHTML = `
      <div class="detail-content">
        <div class="detail-header">
          <h2 class="detail-title">${config.name || team.name}</h2>
          <div class="detail-meta">
            <span>Created: ${createdAt}</span>
            <span>Members: ${members.length}</span>
          </div>
        </div>

        <div class="detail-section">
          <h3 class="detail-section-title">Description</h3>
          <p style="color: var(--text-secondary); font-size: 0.875rem;">
            ${config.description || 'No description'}
          </p>
        </div>

        <div class="detail-section">
          <h3 class="detail-section-title">Members (${members.length})</h3>
          ${members.map((member, idx) => {
            const color = this.getMemberColor(member.name || member.agentId);
            return `
              <div class="member-item ${this.selectedMember === (member.name || member.agentId) ? 'selected' : ''}"
                   style="margin-bottom: 0.5rem; padding: 0.75rem; background: var(--bg-secondary); border: 1px solid var(--border-color); border-radius: 6px;"
                   onclick="monitor.selectMember('${team.name}', '${member.name || member.agentId}')">
                <span class="member-dot ${color}"></span>
                <span class="member-name" style="font-weight: 500;">${member.name || member.agentId}</span>
                <span class="member-badge">${member.backendType || 'in-process'}</span>
                <span class="member-badge">${member.model || ''}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  renderMemberDetail(member, teamName) {
    const detail = document.getElementById('team-detail');
    const color = this.getMemberColor(member.name || member.agentId);
    const joinedAt = new Date(member.joinedAt).toLocaleString();

    detail.innerHTML = `
      <div class="detail-content">
        <div class="detail-header">
          <div style="display: flex; align-items: center; gap: 0.75rem;">
            <span class="member-dot ${color}" style="width: 12px; height: 12px;"></span>
            <h2 class="detail-title">${member.name || member.agentId}</h2>
          </div>
          <div class="detail-meta">
            <span>Team: ${teamName}</span>
            <span>Joined: ${joinedAt}</span>
          </div>
        </div>

        <div class="detail-section">
          <h3 class="detail-section-title">Information</h3>
          <div class="member-detail-card">
            <div class="member-detail-info">
              <div class="info-row">
                <span class="info-label">Agent ID:</span>
                <span class="info-value">${member.agentId || '-'}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Type:</span>
                <span class="info-value">${member.agentType || '-'}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Model:</span>
                <span class="info-value">${member.model || '-'}</span>
              </div>
              <div class="info-row">
                <span class="info-label">Backend:</span>
                <span class="info-value">${member.backendType || 'in-process'}</span>
              </div>
              <div class="info-row">
                <span class="info-label">CWD:</span>
                <span class="info-value" style="font-family: monospace; font-size: 0.75rem;">${member.cwd || '-'}</span>
              </div>
            </div>
          </div>
        </div>

        ${member.prompt ? `
        <div class="detail-section">
          <h3 class="detail-section-title">Prompt</h3>
          <div class="member-prompt">${this.escapeHtml(member.prompt)}</div>
        </div>
        ` : ''}
      </div>
    `;
  }

  renderInboxMessages(team) {
    const list = document.getElementById('inbox-list');
    const inboxes = team.inboxes || {};
    const allMessages = [];

    Object.entries(inboxes).forEach(([name, messages]) => {
      if (Array.isArray(messages)) {
        messages.forEach(msg => {
          allMessages.push({ ...msg, inboxName: name });
        });
      }
    });

    allMessages.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    if (allMessages.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">💬</div>
          <div>No messages</div>
        </div>
      `;
      return;
    }

    list.innerHTML = allMessages.slice(0, 30).map(msg => {
      const isProtocol = this.isProtocolMessage(msg.text);
      return `
        <div class="inbox-message ${msg.read ? '' : 'unread'}">
          <div class="message-header">
            <span class="message-from">
              <span class="member-dot ${this.getMemberColor(msg.from)}"></span>
              ${msg.from}
            </span>
            <span class="message-time">${this.formatTime(msg.timestamp)}</span>
          </div>
          <div class="message-content ${isProtocol ? 'protocol' : ''}">
            ${isProtocol ? this.formatProtocolMessage(msg.text) : this.escapeHtml(msg.text)}
          </div>
        </div>
      `;
    }).join('');
  }

  isProtocolMessage(text) {
    try {
      const parsed = JSON.parse(text);
      return parsed.type && ['idle_notification', 'shutdown_request', 'shutdown_approved', 'task_completed'].includes(parsed.type);
    } catch {
      return false;
    }
  }

  formatProtocolMessage(text) {
    try {
      const parsed = JSON.parse(text);
      const typeLabels = {
        idle_notification: '💤 Idle',
        shutdown_request: '🔻 Shutdown',
        shutdown_approved: '✅ Approved',
        task_completed: '✓ Completed'
      };
      return `<strong>${typeLabels[parsed.type] || parsed.type}</strong>\n${JSON.stringify(parsed, null, 2)}`;
    } catch {
      return this.escapeHtml(text);
    }
  }

  getMemberColor(name) {
    let hash = 0;
    for (let i = 0; i < (name || '').length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return this.colors[Math.abs(hash) % this.colors.length];
  }

  addEvent(event) {
    this.events.unshift(event);
    if (this.events.length > this.maxEvents) {
      this.events.pop();
    }
    this.renderEvents();
  }

  renderEvents() {
    const list = document.getElementById('events-list');

    if (this.events.length === 0) {
      list.innerHTML = '';
      return;
    }

    const iconMap = { add: '➕', change: '✏️', unlink: '🗑️' };

    list.innerHTML = this.events.slice(0, 30).map(event => `
      <div class="event-item">
        <span class="event-icon ${event.type}">${iconMap[event.type] || '📄'}</span>
        <div class="event-details">
          <div class="event-path">${event.relativePath}</div>
          <div class="event-meta">
            <span class="event-tag ${event.category}">${event.category || 'other'}</span>
          </div>
        </div>
        <span class="event-time">${this.formatTime(event.timestamp)}</span>
      </div>
    `).join('');
  }

  formatTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;

    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;

    return date.toLocaleDateString();
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.monitor = new ClaudeMonitor();
});
