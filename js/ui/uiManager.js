/* Lobby Panels, Match HUD, Minimap, Killfeed & Modals */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});
  const { GAME_CONFIG, escapeHtml } = ns;

  class UIManager {
    constructor(app) {
      this.app = app;
      this.activePanel = null;
      this.activeSettingsTab = 'controls';
      this.closeTimer = null;
      this.hitTimer = null;
      this.vignetteTimer = null;
      this.bindStaticEvents();
    }

    bindStaticEvents() {
      // Left Lobby Navigation
      document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.app.audio.unlock();
          this.app.audio.playUI('panel');
          const panel = btn.getAttribute('data-panel');
          if (this.activePanel === panel) this.closePanel();
          else this.openPanel(panel);
        });
      });

      document.getElementById('top-profile-chip').addEventListener('click', () => {
        this.app.audio.unlock();
        this.app.audio.playUI('panel');
        if (this.activePanel === 'profile') this.closePanel();
        else this.openPanel('profile');
      });

      document.getElementById('floating-panel-close').addEventListener('click', () => {
        this.app.audio.playUI('click');
        this.closePanel();
      });

      // Right-Center Floating Squad Dock Controls
      const sqToggle = document.getElementById('btn-squad-toggle');
      const sqCard = document.getElementById('lobby-squad-dock');
      if (sqToggle && sqCard) {
        sqToggle.addEventListener('click', () => {
          const collapsed = sqCard.classList.toggle('collapsed');
          sqToggle.textContent = collapsed ? '+' : '−';
          sqToggle.setAttribute('aria-expanded', String(!collapsed));
          this.app.audio.playUI('click');
        });
      }

      const sqCopy = document.getElementById('btn-copy-code');
      if (sqCopy) {
        sqCopy.addEventListener('click', () => {
          const code = this.app.lobby.hostCode || this.app.net.peerId || '';
          if (!code) {
            this.toast('Lobby code is still initializing.', 'error');
            return;
          }
          this.app.audio.playUI('click');
          this.copyText(code);
        });
      }

      const sqJoin = document.getElementById('btn-join-lobby');
      const sqInput = document.getElementById('inp-join-code');
      const triggerJoin = () => {
        if (!sqInput) return;
        this.app.audio.playUI('click');
        this.app.net.joinLobby(sqInput.value);
      };
      if (sqJoin) sqJoin.addEventListener('click', triggerJoin);
      if (sqInput) {
        sqInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            triggerJoin();
          }
        });
      }

      const sqLeave = document.getElementById('btn-leave-squad');
      if (sqLeave) {
        sqLeave.addEventListener('click', () => {
          this.app.audio.playUI('click');
          this.app.net.returnToOwnHost();
          this.toast('Returned to your own host lobby.');
        });
      }

      // Battle Menu (opens floating battle container)
      document.getElementById('btn-battle').addEventListener('click', () => {
        this.app.audio.unlock();
        this.app.audio.playUI('click');
        if (this.activePanel === 'battle') this.closePanel();
        else this.openPanel('battle');
      });

      const loadoutPill = document.querySelector('.loadout-pill');
      if (loadoutPill) {
        loadoutPill.style.cursor = 'pointer';
        loadoutPill.title = 'Open Battle Modes & Rules';
        loadoutPill.addEventListener('click', () => {
          this.app.audio.unlock();
          this.app.audio.playUI('click');
          if (this.activePanel === 'battle') this.closePanel();
          else this.openPanel('battle');
        });
      }

      // Ready (Guest only)
      document.getElementById('btn-ready').addEventListener('click', () => {
        this.app.audio.unlock();
        this.app.lobby.toggleGuestReady();
      });

      // Match Pause, Scoreboard & Weapon Quick-Reload Controls
      document.getElementById('hud-btn-pause').addEventListener('click', () => {
        if (this.app.state === 'match') this.app.match.setPaused(true);
      });
      const scoreBtn = document.getElementById('hud-btn-score');
      if (scoreBtn) {
        scoreBtn.addEventListener('click', () => {
          if (this.app.state !== 'match') return;
          const sb = document.getElementById('hud-live-scoreboard');
          const willShow = sb.classList.contains('hidden');
          sb.classList.toggle('hidden', !willShow);
          if (willShow) this.app.match.renderLiveScoreboard();
        });
      }
      const wpnCard = document.getElementById('hud-weapon-card');
      if (wpnCard) {
        wpnCard.addEventListener('click', () => {
          if (this.app.state !== 'match' || this.app.match.isPaused) return;
          if (this.app.net.isHost) this.app.match.triggerReloadById(this.app.net.peerId || 'local');
          else this.app.net.sendToHost({ type: 'PLAYER_RELOAD' });
        });
      }

      document.getElementById('btn-resume-combat').addEventListener('click', () => {
        this.app.audio.unlock();
        if (this.app.state === 'match') this.app.match.requestLock();
      });

      document.getElementById('btn-exit-match').addEventListener('click', () => {
        if (this.app.net.isHost) {
          this.app.net.broadcast({ type: 'RETURN_LOBBY' });
        } else {
          this.app.net.sendToHost({ type: 'GUEST_LEAVE_MATCH' });
        }
        this.app.exitMatchToLobby(false);
      });

      document.getElementById('btn-return-lobby').addEventListener('click', () => {
        this.app.audio.playUI('click');
        if (this.app.net.isHost) {
          this.app.net.broadcast({ type: 'RETURN_LOBBY' });
        } else {
          this.app.net.sendToHost({ type: 'GUEST_LEAVE_MATCH' });
        }
        this.app.exitMatchToLobby(false);
      });

      document.getElementById('btn-pause-mute').addEventListener('click', () => {
        this.app.audio.unlock();
        const s = this.app.storage.data.settings;
        s.muted = !s.muted;
        this.app.storage.save();
        this.updateAudioIcon();
      });

      document.getElementById('btn-pause-autofire').addEventListener('click', () => {
        const s = this.app.storage.data.settings;
        s.autoFire = s.autoFire === false;
        this.app.storage.save();
        this.app.audio.playUI('click');
        this.updateAudioIcon();
      });

      document.getElementById('btn-pause-gfx').addEventListener('click', () => {
        const order = ['low', 'medium', 'high'];
        const s = this.app.storage.data.settings;
        s.graphicsQuality = order[(order.indexOf(s.graphicsQuality) + 1) % order.length];
        this.app.storage.save();
        this.app.applyGraphicsQuality();
        this.app.audio.playUI('click');
        this.updateAudioIcon();
      });

      document.getElementById('btn-pause-ctrl').addEventListener('click', () => {
        const order = ['auto', 'pc', 'touch'];
        const s = this.app.storage.data.settings;
        s.controlLayout = order[(order.indexOf(s.controlLayout || 'auto') + 1) % order.length];
        this.app.storage.save();
        this.app.match.syncHudSettings();
        this.app.audio.playUI('click');
        this.updateAudioIcon();
      });

      // Pause menu sliders
      const pSens = document.getElementById('pause-sens-slider');
      pSens.addEventListener('input', () => {
        const v = parseFloat(pSens.value);
        this.app.storage.data.settings.mouseSens = v;
        this.app.storage.save();
        document.getElementById('pause-sens-val').textContent = v.toFixed(1);
      });

      const pFov = document.getElementById('pause-fov-slider');
      pFov.addEventListener('input', () => {
        const v = parseInt(pFov.value, 10);
        this.app.storage.data.settings.fov = v;
        this.app.storage.save();
        document.getElementById('pause-fov-val').textContent = v + '°';
      });

      const pVol = document.getElementById('pause-vol-slider');
      pVol.addEventListener('input', () => {
        const v = parseInt(pVol.value, 10);
        this.app.storage.data.settings.volume = v;
        this.app.storage.save();
        document.getElementById('pause-vol-val').textContent = v + '%';
      });

      this.updateAudioIcon();
    }

    updateAudioIcon() {
      const s = this.app.storage.data.settings;
      const muteBtn = document.getElementById('btn-pause-mute');
      muteBtn.textContent = s.muted ? 'Audio: Muted' : 'Audio: On';
      muteBtn.classList.toggle('is-on', !s.muted);
      const afBtn = document.getElementById('btn-pause-autofire');
      afBtn.textContent = `Auto-Fire: ${s.autoFire !== false ? 'ON' : 'OFF'}`;
      afBtn.classList.toggle('is-on', s.autoFire !== false);
      document.getElementById('btn-pause-gfx').textContent = `Graphics: ${(s.graphicsQuality || 'high').toUpperCase()}`;
      document.getElementById('btn-pause-ctrl').textContent = `Controls: ${(s.controlLayout || 'auto').toUpperCase()}`;
      document.getElementById('pause-sens-slider').value = s.mouseSens;
      document.getElementById('pause-sens-val').textContent = Number(s.mouseSens).toFixed(1);
      document.getElementById('pause-fov-slider').value = s.fov || 58;
      document.getElementById('pause-fov-val').textContent = (s.fov || 58) + '°';
      document.getElementById('pause-vol-slider').value = s.volume;
      document.getElementById('pause-vol-val').textContent = s.volume + '%';
    }

    updateNetworkStatus(state, text) {
      const dot = document.getElementById('squad-status-dot');
      if (dot) {
        dot.className = 'squad-status-dot ' + (state === 'online' ? 'online' : state === 'error' ? 'error' : '');
      }
      const txtEl = document.getElementById('squad-status-text');
      if (txtEl) {
        txtEl.textContent = state === 'online' ? 'ONLINE' : (state === 'error' ? 'OFFLINE' : (text || 'SYNC'));
      }
    }

    renderLobbyHUD() {
      const prof = this.app.storage.data.profile;
      const load = this.app.storage.data.loadout;
      const av = GAME_CONFIG.AVATARS.find(a => a.id === prof.avatarId) || GAME_CONFIG.AVATARS[0];
      const ch = GAME_CONFIG.CHARACTERS.find(c => c.id === load.characterId) || GAME_CONFIG.CHARACTERS[0];
      const wp = GAME_CONFIG.WEAPONS.find(w => w.id === load.weaponId) || GAME_CONFIG.WEAPONS[0];

      document.getElementById('top-avatar').innerHTML = av.svg;
      document.getElementById('top-username').textContent = prof.username;
      document.getElementById('top-stats-sub').textContent = `${prof.playerId} · ${prof.wins}W · ${prof.kills}K`;

      const isHost = this.app.net.isHost;
      const roleBadge = document.getElementById('top-role-badge');
      roleBadge.textContent = isHost ? 'HOST' : 'SQUAD';
      roleBadge.className = 'badge ' + (isHost ? 'badge-host' : 'badge-ready');

      document.getElementById('summary-char').textContent = ch.name;
      document.getElementById('summary-weapon').textContent = wp.name;

      // Strictly enforce Host vs Guest main action button
      const battleBtn = document.getElementById('btn-battle');
      const readyBtn = document.getElementById('btn-ready');
      battleBtn.classList.toggle('hidden', !isHost);
      readyBtn.classList.toggle('hidden', isHost);

      const selMode = this.app.lobby.selectedMode || 'cpc';
      const modeCfg = GAME_CONFIG.GAME_MODES[selMode] || GAME_CONFIG.GAME_MODES.cpc;
      const modeTagEl = document.getElementById('lobby-mode-tag');
      if (modeTagEl) modeTagEl.textContent = modeCfg.short;

      if (!isHost) {
        const isRdy = this.app.lobby.localReady;
        readyBtn.textContent = isRdy ? 'READY' : 'READY UP';
        readyBtn.classList.toggle('is-ready', isRdy);
      }

      // Sync Right-Center Floating Open Squad Dock
      const roster = this.app.lobby.roster || [];
      const localId = this.app.net.peerId || 'local';
      const code = this.app.lobby.hostCode || this.app.net.peerId || 'SYNC...';

      const countEl = document.getElementById('squad-count-badge');
      if (countEl) countEl.textContent = `${roster.length} / ${GAME_CONFIG.MAX_HUMANS}`;
      const roleEl = document.getElementById('squad-role-label');
      if (roleEl) roleEl.textContent = isHost ? 'HOST' : 'MEMBER';
      const codeEl = document.getElementById('squad-code-val');
      if (codeEl) codeEl.textContent = code;
      const leaveBtn = document.getElementById('btn-leave-squad');
      if (leaveBtn) leaveBtn.classList.toggle('hidden', isHost);

      const membersEl = document.getElementById('lobby-squad-members');
      if (membersEl) {
        membersEl.innerHTML = roster.map(p => {
          const pChar = GAME_CONFIG.CHARACTERS.find(c => c.id === p.characterId)?.name || p.characterId;
          const pWpn = GAME_CONFIG.WEAPONS.find(w => w.id === p.weaponId)?.name || p.weaponId;
          const badge = p.isHost
            ? '<span class="badge badge-host">HOST</span>'
            : (p.isReady ? '<span class="badge badge-ready">RDY</span>' : '<span class="badge badge-wait">WAIT</span>');
          return `<div class="party-slot ${p.peerId === localId ? 'is-self' : ''}">
            <div class="party-player-info">
              <span class="party-player-name">${escapeHtml(p.username)}</span>
              <span class="party-player-loadout">${escapeHtml(pChar)} · ${escapeHtml(pWpn)}</span>
            </div>
            ${badge}
          </div>`;
        }).join('');
      }

      const aiBots = Math.max(0, GAME_CONFIG.TEAM_SIZE - roster.length);
      const aiNoteEl = document.getElementById('squad-autofill-note');
      if (aiNoteEl) {
        aiNoteEl.textContent = aiBots > 0
          ? `+${aiBots} AI Ally Bot${aiBots > 1 ? 's' : ''} Auto-Fill · 5v5`
          : 'Full 5-Player Alpha Squad · 5v5';
      }
    }

    openPanel(panelName) {
      this.activePanel = panelName;
      document.querySelectorAll('.nav-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-panel') === panelName);
      });
      document.getElementById('top-profile-chip').classList.toggle('active', panelName === 'profile');

      const titles = {
        profile: 'Profile',
        characters: 'Characters',
        weapons: 'Weapons',
        settings: 'Settings',
        battle: 'Battle Modes'
      };
      document.getElementById('floating-panel-title').textContent = titles[panelName] || panelName;
      this.renderPanelContent(panelName);

      const backdrop = document.getElementById('floating-panel-backdrop');
      const panel = document.getElementById('floating-panel');
      clearTimeout(this.closeTimer);
      const alreadyOpen = !backdrop.classList.contains('hidden');
      backdrop.classList.remove('hidden');
      this.positionFloatingPanel(panelName);
      if (alreadyOpen) {
        panel.classList.add('open');
      } else {
        panel.classList.remove('open');
        requestAnimationFrame(() => panel.classList.add('open'));
      }
    }

    positionFloatingPanel(panelName) {
      const panel = document.getElementById('floating-panel');
      if (!panel) return;
      const widths = {
        profile: 336,
        characters: 344,
        weapons: 368,
        settings: 336,
        battle: 430
      };
      const targetW = Math.min(widths[panelName] || 348, window.innerWidth - 36);
      panel.style.width = `${targetW}px`;

      if (window.innerWidth <= 860) {
        panel.classList.remove('from-top');
        return;
      }

      if (panelName === 'battle') {
        panel.classList.remove('from-top');
        const bBtn = document.getElementById('btn-battle');
        const rBtn = document.getElementById('btn-ready');
        const anchor = (bBtn && !bBtn.classList.contains('hidden')) ? bBtn : rBtn;
        const rect = anchor ? anchor.getBoundingClientRect() : { right: window.innerWidth - 20, top: window.innerHeight - 76 };
        const panelH = Math.min(panel.offsetHeight || 470, window.innerHeight - 92);
        const left = Math.max(16, Math.min(window.innerWidth - targetW - 18, rect.right - targetW));
        const top = Math.max(66, rect.top - panelH - 12);
        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
        return;
      }

      if (panelName === 'profile') {
        const chip = document.getElementById('top-profile-chip');
        const r = chip ? chip.getBoundingClientRect() : { left: 20, bottom: 56 };
        panel.classList.add('from-top');
        panel.style.left = `${Math.max(16, Math.round(r.left))}px`;
        panel.style.top = `${Math.round(r.bottom + 8)}px`;
        return;
      }

      panel.classList.remove('from-top');
      const nav = document.querySelector('.lobby-nav');
      const btn = document.querySelector(`.nav-btn[data-panel="${panelName}"]`);
      const navRect = nav ? nav.getBoundingClientRect() : { right: 182 };
      const btnRect = btn ? btn.getBoundingClientRect() : { top: window.innerHeight * 0.35 };
      const panelH = Math.min(panel.offsetHeight || 340, window.innerHeight - 104);
      const rawTop = btnRect.top - 14;
      const maxTop = Math.max(70, window.innerHeight - panelH - 22);
      const clampedTop = Math.max(70, Math.min(maxTop, rawTop));

      panel.style.left = `${Math.round(navRect.right + 12)}px`;
      panel.style.top = `${Math.round(clampedTop)}px`;
    }

    closePanel() {
      if (!this.activePanel) return;
      this.activePanel = null;
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.getElementById('top-profile-chip').classList.remove('active');
      const backdrop = document.getElementById('floating-panel-backdrop');
      const panel = document.getElementById('floating-panel');
      panel.classList.remove('open');
      clearTimeout(this.closeTimer);
      this.closeTimer = setTimeout(() => {
        if (!this.activePanel) backdrop.classList.add('hidden');
      }, 130);
    }

    renderPanelContent(name) {
      const body = document.getElementById('floating-panel-body');
      const prof = this.app.storage.data.profile;
      const load = this.app.storage.data.loadout;
      const sett = this.app.storage.data.settings;

      if (name === 'profile') {
        const kd = prof.deaths > 0 ? (prof.kills / prof.deaths).toFixed(2) : prof.kills.toFixed(2);
        const winRate = prof.matches > 0 ? Math.round((prof.wins / prof.matches) * 100) + '%' : '0%';
        body.innerHTML = `
        <div class="form-group">
          <label class="form-label" for="inp-username"><span>Callsign</span><span>${escapeHtml(prof.playerId)}</span></label>
          <div style="display:flex;gap:7px;">
            <input class="text-input" id="inp-username" maxlength="18" value="${escapeHtml(prof.username)}" style="padding:8px 10px;font-size:0.84rem;" />
            <button class="btn btn-primary" id="btn-save-name" style="padding:8px 14px;">Save</button>
          </div>
        </div>
        <div class="form-group">
          <div class="form-label"><span>Emblem</span></div>
          <div class="avatar-strip">
            ${GAME_CONFIG.AVATARS.map(a => `
              <div class="avatar-pill ${a.id === prof.avatarId ? 'selected' : ''}" data-avatar="${a.id}" title="${a.name}">
                <div style="transform:scale(0.86);line-height:0;">${a.svg}</div>
                <div style="font-size:0.58rem;font-weight:700;color:#dce9f5;">${a.name}</div>
              </div>
            `).join('')}
          </div>
        </div>
        <div class="form-group">
          <div class="form-label"><span>Career</span><span>WR ${winRate}</span></div>
          <div class="stat-strip-4">
            <div class="stat-chip"><div class="stat-chip-val">${prof.wins}</div><div class="stat-chip-lbl">Wins</div></div>
            <div class="stat-chip"><div class="stat-chip-val">${prof.kills}</div><div class="stat-chip-lbl">Kills</div></div>
            <div class="stat-chip"><div class="stat-chip-val">${prof.matches}</div><div class="stat-chip-lbl">Plays</div></div>
            <div class="stat-chip"><div class="stat-chip-val">${kd}</div><div class="stat-chip-lbl">K/D</div></div>
          </div>
        </div>
      `;
        body.querySelector('#btn-save-name').addEventListener('click', () => {
          const val = body.querySelector('#inp-username').value.trim();
          if (!val) { this.toast('Username cannot be empty.', 'error'); return; }
          prof.username = val.slice(0, 18);
          this.app.storage.save();
          this.app.lobby.syncLocalChanges();
          this.app.audio.playUI('click');
          this.toast('Callsign updated', 'success');
        });
        body.querySelectorAll('[data-avatar]').forEach(el => {
          el.addEventListener('click', () => {
            prof.avatarId = el.getAttribute('data-avatar');
            this.app.storage.save();
            this.app.lobby.syncLocalChanges();
            this.app.audio.playUI('click');
            this.renderPanelContent('profile');
          });
        });
      } else if (name === 'characters') {
        body.innerHTML = `<div class="grid-2">
        ${GAME_CONFIG.CHARACTERS.map(c => `
          <div class="select-card ${c.id === load.characterId ? 'selected' : ''}" data-char="${c.id}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-size:0.80rem;">${c.name}</strong>
              <span class="swatch" style="background:#${c.accent.toString(16).padStart(6, '0')}"></span>
            </div>
            <div style="font-size:0.62rem;color:var(--neon-cyan);font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">${c.ability || c.role || ''}</div>
          </div>
        `).join('')}
      </div>`;
        body.querySelectorAll('[data-char]').forEach(el => {
          el.addEventListener('click', () => {
            load.characterId = el.getAttribute('data-char');
            this.app.storage.save();
            this.app.lobby.syncLocalChanges();
            this.app.audio.playUI('click');
            this.renderPanelContent('characters');
          });
        });
      } else if (name === 'weapons') {
        const activeW = GAME_CONFIG.WEAPONS.find(w => w.id === load.weaponId) || GAME_CONFIG.WEAPONS[0];
        body.innerHTML = `
        <div class="grid-2">
          ${GAME_CONFIG.WEAPONS.map(w => `
            <div class="select-card ${w.id === load.weaponId ? 'selected' : ''}" data-weapon="${w.id}">
              <strong style="font-size:0.78rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${w.name}</strong>
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.60rem;color:var(--text-muted);font-family:var(--font-mono);">
                <span style="color:var(--neon-cyan);font-weight:700;">${w.category.split(' ')[0]}</span>
                <span>${w.magSize} · ${w.reloadTime}s</span>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="armory-spec-box">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:0.78rem;color:#f4f8fc;">${activeW.name}</strong>
            <span style="font-size:0.64rem;font-family:var(--font-mono);color:var(--neon-cyan);">MAG ${activeW.magSize} · RLD ${activeW.reloadTime}s</span>
          </div>
          <div class="grid-2" style="gap:6px 12px;">
            <div class="stat-bar-row"><span class="stat-bar-label">DMG</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeW.stats.dmg}%"></div></div></div>
            <div class="stat-bar-row"><span class="stat-bar-label">ROF</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeW.stats.rof}%"></div></div></div>
            <div class="stat-bar-row"><span class="stat-bar-label">ACC</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeW.stats.acc}%"></div></div></div>
            <div class="stat-bar-row"><span class="stat-bar-label">MOB</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeW.stats.mob}%"></div></div></div>
          </div>
        </div>
      `;
        body.querySelectorAll('[data-weapon]').forEach(el => {
          el.addEventListener('click', () => {
            load.weaponId = el.getAttribute('data-weapon');
            this.app.storage.save();
            this.app.lobby.syncLocalChanges();
            this.app.audio.playUI('click');
            this.renderPanelContent('weapons');
          });
        });
      } else if (name === 'settings') {
        const tab = this.activeSettingsTab || 'controls';
        const tabsHtml = `
          <div class="settings-tabs">
            ${[
              ['controls', 'Controls'],
              ['graphics', 'Graphics'],
              ['gameplay', 'Gameplay'],
              ['audio', 'Audio']
            ].map(([id, lbl]) => `
              <button class="settings-tab-btn ${tab === id ? 'active' : ''}" data-stab="${id}">${lbl}</button>
            `).join('')}
          </div>
        `;

        let tabBody = '';
        if (tab === 'controls') {
          tabBody = `
            <div class="form-group">
              <div class="form-label"><span>Control Layout</span><span>${(sett.controlLayout || 'auto').toUpperCase()}</span></div>
              <div class="seg-grid">
                ${[['auto', 'Auto'], ['pc', 'PC Keys'], ['touch', 'Touch']].map(([val, lbl]) => `
                  <button class="seg-btn ${(sett.controlLayout || 'auto') === val ? 'active' : ''}" data-ctrl="${val}">${lbl}</button>
                `).join('')}
              </div>
            </div>
            <div class="form-group">
              <div class="form-label"><span>Hip-Fire Aim Sensitivity</span><span id="set-msens-v">${Number(sett.mouseSens).toFixed(1)}</span></div>
              <input type="range" id="set-msens" min="0.2" max="2.5" step="0.1" value="${sett.mouseSens}" />
            </div>
            <div class="form-group">
              <div class="form-label"><span>Scope (ADS) Sensitivity</span><span id="set-asens-v">${Number(sett.adsSens || 0.6).toFixed(1)}x</span></div>
              <input type="range" id="set-asens" min="0.2" max="1.5" step="0.1" value="${sett.adsSens || 0.6}" />
            </div>
            <div class="form-group">
              <div class="form-label"><span>Touch / Orbit Camera Speed</span><span id="set-csens-v">${Number(sett.cameraSens).toFixed(1)}</span></div>
              <input type="range" id="set-csens" min="0.2" max="2.5" step="0.1" value="${sett.cameraSens}" />
            </div>
            <label class="toggle-row">
              <span>Invert Y-Axis Pitch</span>
              <span class="ns-switch"><input type="checkbox" id="set-inverty" ${sett.invertY ? 'checked' : ''} /><span class="ns-slider"></span></span>
            </label>
            <label class="toggle-row">
              <span>Smart Crosshair Auto-Fire</span>
              <span class="ns-switch"><input type="checkbox" id="set-autofire" ${sett.autoFire !== false ? 'checked' : ''} /><span class="ns-slider"></span></span>
            </label>
            <div class="keycap-strip">
              <span class="keycap">WASD</span> Move
              <span class="keycap">LMB/RMB</span> Fire/Scope
              <span class="keycap">Shift</span> Sprint
              <span class="keycap">C</span> Crouch
              <span class="keycap">Space</span> Jump
              <span class="keycap">R</span> Reload
              <span class="keycap">Tab</span> Score
            </div>
          `;
        } else if (tab === 'graphics') {
          tabBody = `
            <div class="form-group">
              <div class="form-label"><span>Render Quality</span><span>${(sett.graphicsQuality || 'high').toUpperCase()}</span></div>
              <div class="seg-grid">
                ${['low', 'medium', 'high'].map(q => `
                  <button class="seg-btn ${sett.graphicsQuality === q ? 'active' : ''}" data-gfx="${q}">${q}</button>
                `).join('')}
              </div>
            </div>
            <div class="form-group">
              <div class="form-label"><span>Camera Field of View (FOV)</span><span id="set-fov-v">${sett.fov || 58}°</span></div>
              <input type="range" id="set-fov" min="50" max="75" step="1" value="${sett.fov || 58}" />
            </div>
            <label class="toggle-row">
              <span>Show Live FPS Counter</span>
              <span class="ns-switch"><input type="checkbox" id="set-fps" ${sett.showFps ? 'checked' : ''} /><span class="ns-slider"></span></span>
            </label>
          `;
        } else if (tab === 'gameplay') {
          tabBody = `
            <div class="form-group">
              <div class="form-label"><span>Bot AI Difficulty</span><span>${(sett.botDifficulty || 'tactical').toUpperCase()}</span></div>
              <div class="seg-grid">
                ${['casual', 'tactical', 'veteran'].map(d => `
                  <button class="seg-btn ${(sett.botDifficulty || 'tactical') === d ? 'active' : ''}" data-botdiff="${d}">${d}</button>
                `).join('')}
              </div>
            </div>
            <div class="form-group">
              <div class="form-label"><span>Crosshair Reticle Color</span><span>${(sett.crosshairColor || 'gold').toUpperCase()}</span></div>
              <div class="seg-grid">
                ${[['gold', 'Gold'], ['cyan', 'Cyan'], ['green', 'Green']].map(([c, lbl]) => `
                  <button class="seg-btn ${(sett.crosshairColor || 'gold') === c ? 'active' : ''}" data-chcol="${c}">${lbl}</button>
                `).join('')}
              </div>
            </div>
            <label class="toggle-row">
              <span>PC Keybind Hints Bar</span>
              <span class="ns-switch"><input type="checkbox" id="set-keyhints" ${sett.showKeyHints !== false ? 'checked' : ''} /><span class="ns-slider"></span></span>
            </label>
            <label class="toggle-row">
              <span>Floating Damage Numbers</span>
              <span class="ns-switch"><input type="checkbox" id="set-dmgnum" ${sett.damageNumbers !== false ? 'checked' : ''} /><span class="ns-slider"></span></span>
            </label>
          `;
        } else {
          tabBody = `
            <div class="form-group">
              <div class="form-label"><span>Master Volume</span><span id="set-vol-v">${sett.volume}%</span></div>
              <input type="range" id="set-vol" min="0" max="100" step="5" value="${sett.volume}" />
            </div>
            <label class="toggle-row">
              <span>Mute All Sound Effects</span>
              <span class="ns-switch"><input type="checkbox" id="set-muted" ${sett.muted ? 'checked' : ''} /><span class="ns-slider"></span></span>
            </label>
          `;
        }

        body.innerHTML = `
          ${tabsHtml}
          <div style="display:flex;flex-direction:column;gap:10px;">${tabBody}</div>
          <div class="settings-footer">
            <span style="font-size:0.66rem;color:var(--text-muted);">Changes auto-saved locally</span>
            <button class="btn" id="btn-reset-settings" style="padding:6px 12px;font-size:0.70rem;">Reset Defaults</button>
          </div>
        `;

        body.querySelectorAll('[data-stab]').forEach(btn => {
          btn.addEventListener('click', () => {
            this.activeSettingsTab = btn.getAttribute('data-stab');
            this.app.audio.playUI('click');
            this.renderPanelContent('settings');
          });
        });

        const bindSlider = (sel, valSel, suffix, onVal) => {
          const el = body.querySelector(sel);
          if (!el) return;
          el.addEventListener('input', (e) => {
            const v = onVal(e.target.value);
            const vEl = body.querySelector(valSel);
            if (vEl) vEl.textContent = v + suffix;
            this.app.storage.save();
            this.updateAudioIcon();
          });
        };
        const bindCheck = (sel, onCheck) => {
          const el = body.querySelector(sel);
          if (!el) return;
          el.addEventListener('change', (e) => {
            onCheck(e.target.checked);
            this.app.storage.save();
            this.app.audio.playUI('click');
            this.updateAudioIcon();
          });
        };

        bindSlider('#set-msens', '#set-msens-v', '', v => (sett.mouseSens = parseFloat(v)).toFixed(1));
        bindSlider('#set-asens', '#set-asens-v', 'x', v => (sett.adsSens = parseFloat(v)).toFixed(1));
        bindSlider('#set-csens', '#set-csens-v', '', v => (sett.cameraSens = parseFloat(v)).toFixed(1));
        bindSlider('#set-fov', '#set-fov-v', '°', v => (sett.fov = parseInt(v, 10)));
        bindSlider('#set-vol', '#set-vol-v', '%', v => (sett.volume = parseInt(v, 10)));

        bindCheck('#set-inverty', c => { sett.invertY = c; });
        bindCheck('#set-autofire', c => { sett.autoFire = c; });
        bindCheck('#set-fps', c => { sett.showFps = c; });
        bindCheck('#set-keyhints', c => { sett.showKeyHints = c; });
        bindCheck('#set-dmgnum', c => { sett.damageNumbers = c; });
        bindCheck('#set-muted', c => { sett.muted = c; });

        body.querySelectorAll('[data-ctrl]').forEach(btn => {
          btn.addEventListener('click', () => {
            sett.controlLayout = btn.getAttribute('data-ctrl');
            this.app.storage.save();
            this.app.audio.playUI('click');
            this.updateAudioIcon();
            this.renderPanelContent('settings');
          });
        });
        body.querySelectorAll('[data-gfx]').forEach(btn => {
          btn.addEventListener('click', () => {
            sett.graphicsQuality = btn.getAttribute('data-gfx');
            this.app.storage.save();
            this.app.applyGraphicsQuality();
            this.app.audio.playUI('click');
            this.updateAudioIcon();
            this.renderPanelContent('settings');
          });
        });
        body.querySelectorAll('[data-botdiff]').forEach(btn => {
          btn.addEventListener('click', () => {
            sett.botDifficulty = btn.getAttribute('data-botdiff');
            this.app.storage.save();
            this.app.audio.playUI('click');
            this.renderPanelContent('settings');
          });
        });
        body.querySelectorAll('[data-chcol]').forEach(btn => {
          btn.addEventListener('click', () => {
            sett.crosshairColor = btn.getAttribute('data-chcol');
            this.app.storage.save();
            this.app.audio.playUI('click');
            this.renderPanelContent('settings');
          });
        });

        const resetBtn = body.querySelector('#btn-reset-settings');
        if (resetBtn) {
          resetBtn.addEventListener('click', () => {
            this.app.storage.data.settings = this.app.storage.defaultData().settings;
            this.app.storage.save();
            this.app.applyGraphicsQuality();
            this.app.audio.playUI('click');
            this.updateAudioIcon();
            this.toast('Settings reset to defaults', 'success');
            this.renderPanelContent('settings');
          });
        }
      } else if (name === 'battle') {
        const isHost = this.app.net.isHost;
        const selected = this.app.lobby.selectedMode || 'cpc';
        const cfg = GAME_CONFIG.GAME_MODES[selected] || GAME_CONFIG.GAME_MODES.cpc;
        const humanCount = Math.min(GAME_CONFIG.TEAM_SIZE, Math.max(1, this.app.lobby.roster.length));
        const alphaBots = GAME_CONFIG.TEAM_SIZE - humanCount;

        const svgCpc = `
          <svg viewBox="0 0 180 76" width="100%" height="58" aria-hidden="true">
            <rect x="6" y="10" width="168" height="56" rx="5" fill="#172434" stroke="#475569" stroke-width="1.2"/>
            <polygon points="10,14 170,14 170,22 10,22" fill="#b91c1c" opacity="0.85"/>
            <polygon points="10,54 170,54 170,62 10,62" fill="#b91c1c" opacity="0.85"/>
            <rect x="44" y="25" width="92" height="26" rx="2" fill="#334155" stroke="#eab308" stroke-width="0.9" stroke-dasharray="3 2"/>
            <polygon points="90,28 97,38 90,48 83,38" fill="#cbd5e1"/>
            <polygon points="30,30 36,38 30,46 24,38" fill="#38bdf8"/>
            <polygon points="150,30 156,38 150,46 144,38" fill="#f43f5e"/>
            <text x="30" y="41" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="800">A</text>
            <text x="90" y="41" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="800">B</text>
            <text x="150" y="41" text-anchor="middle" fill="#0f172a" font-size="8" font-weight="800">C</text>
          </svg>`;

        const svgTdm = `
          <svg viewBox="0 0 180 76" width="100%" height="58" aria-hidden="true">
            <rect x="10" y="8" width="160" height="60" rx="4" fill="#1e293b" stroke="#38bdf8" stroke-width="1.4"/>
            <rect x="12" y="10" width="14" height="14" fill="#e2e8f0" stroke="#0284c7" stroke-width="1"/>
            <rect x="154" y="10" width="14" height="14" fill="#e2e8f0" stroke="#0284c7" stroke-width="1"/>
            <rect x="12" y="52" width="14" height="14" fill="#e2e8f0" stroke="#0284c7" stroke-width="1"/>
            <rect x="154" y="52" width="14" height="14" fill="#e2e8f0" stroke="#0284c7" stroke-width="1"/>
            <rect x="52" y="20" width="76" height="36" fill="#475569" stroke="#facc15" stroke-width="1"/>
            <rect x="34" y="22" width="14" height="32" fill="#f59e0b" opacity="0.8"/>
            <rect x="132" y="22" width="14" height="32" fill="#f59e0b" opacity="0.8"/>
            <rect x="76" y="30" width="28" height="16" rx="2" fill="#38bdf8" opacity="0.35" stroke="#38bdf8" stroke-width="0.9"/>
            <text x="90" y="41" text-anchor="middle" fill="#f8fafc" font-size="8" font-weight="800">5V5 PIT</text>
          </svg>`;

        const modesHtml = ['cpc', 'tdm'].map(id => {
          const m = GAME_CONFIG.GAME_MODES[id];
          const active = selected === id;
          const durMin = Math.floor(m.duration / 60);
          const durSec = String(m.duration % 60).padStart(2, '0');
          return `
            <button type="button" class="battle-mode-card ${active ? 'active' : ''} ${!isHost ? 'readonly' : ''}" data-mode="${m.id}">
              <div class="battle-mode-top">
                <span class="battle-mode-tag">${escapeHtml(m.short)}</span>
                <span class="battle-mode-limit">${m.scoreLimit} PTS · ${durMin}:${durSec}</span>
              </div>
              <div class="battle-mode-svg">${id === 'cpc' ? svgCpc : svgTdm}</div>
              <div class="battle-mode-name">${escapeHtml(m.name)}</div>
              <div class="battle-mode-map">Map: ${escapeHtml(m.mapName)}</div>
            </button>`;
        }).join('');

        body.innerHTML = `
          <div class="battle-mode-grid">${modesHtml}</div>
          <div class="battle-rules-box">
            <div class="battle-rules-head">
              <span>${escapeHtml(cfg.name)} Rules</span>
              <span class="badge badge-ready">5V5 AUTO-BOT FILL</span>
            </div>
            <p class="battle-rules-desc">${escapeHtml(cfg.ruleSummary)}</p>
            <div class="battle-squad-split">
              <div class="split-side alpha">
                <span class="split-lbl">YOUR TEAM (ALPHA)</span>
                <span class="split-val">${humanCount} Player${humanCount > 1 ? 's' : ''} + ${alphaBots} Bot${alphaBots !== 1 ? 's' : ''} = 5</span>
              </div>
              <div class="split-side bravo">
                <span class="split-lbl">OPPONENT (BRAVO)</span>
                <span class="split-val">5 AI Bots</span>
              </div>
            </div>
          </div>
          ${isHost
            ? `<button type="button" class="btn btn-primary btn-launch-battle" id="btn-launch-battle">LAUNCH BATTLE · ${escapeHtml(cfg.mapName.toUpperCase())}</button>`
            : `<div class="battle-guest-note">Host selects mode and launches the 5v5 match. Ready up in the lobby!</div>`
          }
        `;

        body.querySelectorAll('.battle-mode-card').forEach(card => {
          card.addEventListener('click', () => {
            if (!isHost) {
              this.toast('Only the lobby Host can switch battle mode.');
              return;
            }
            const modeId = card.getAttribute('data-mode');
            this.app.audio.playUI('click');
            this.app.lobby.setMode(modeId);
          });
        });

        const launchBtn = body.querySelector('#btn-launch-battle');
        if (launchBtn) {
          launchBtn.addEventListener('click', () => {
            this.app.audio.playUI('ready');
            this.closePanel();
            this.app.requestStartMatch(this.app.lobby.selectedMode);
          });
        }
      }
    }

    copyText(text) {
      const done = () => this.toast(`Copied lobby code: ${text}`, 'success');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => this.fallbackCopy(text, done));
      } else {
        this.fallbackCopy(text, done);
      }
    }

    fallbackCopy(text, cb) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { }
      document.body.removeChild(ta);
      if (cb) cb();
    }

    showMatchHUD(show) {
      document.getElementById('lobby-ui').classList.toggle('hidden', show);
      document.getElementById('match-hud').classList.toggle('hidden', !show);
      if (!show) {
        const mob = document.getElementById('mobile-controls');
        if (mob) mob.classList.add('hidden');
        const pc = document.getElementById('pc-controls-bar');
        if (pc) pc.classList.add('hidden');
      }
      const stage = document.getElementById('lobby-bg-stage');
      if (stage) stage.classList.toggle('hidden', show);
      if (this.app && this.app.lobbyScene) {
        this.app.lobbyScene.setVideoPaused(show);
      }
      if (show) this.closePanel();
    }

    flashHitmarker(isKill, isHead = false) {
      const el = document.getElementById('hitmarker');
      el.classList.toggle('kill', !!isKill);
      el.classList.toggle('headshot', !!isHead && !isKill);
      el.classList.add('show');
      clearTimeout(this.hitTimer);
      this.hitTimer = setTimeout(() => el.classList.remove('show'), isKill ? 240 : 120);
    }

    spawnDamageNumber(worldPos, amount, isCrit, camera) {
      if (!worldPos || !camera || this.app.storage.data.settings.damageNumbers === false) return;
      const v = worldPos.clone().project(camera);
      if (v.z > 1) return;
      const x = (v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
      const el = document.createElement('div');
      el.className = 'dmg-float' + (isCrit ? ' crit' : '');
      el.textContent = `-${amount}`;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      const container = document.getElementById('damage-numbers');
      if (container) {
        container.appendChild(el);
        setTimeout(() => { if (el.parentNode) el.remove(); }, 750);
      }
    }

    flashDamageVignette() {
      const el = document.getElementById('damage-vignette');
      el.classList.add('hit');
      clearTimeout(this.vignetteTimer);
      this.vignetteTimer = setTimeout(() => el.classList.remove('hit'), 180);
    }

    pushKillFeed(msg) {
      const feed = document.getElementById('hud-killfeed');
      const item = document.createElement('div');
      item.className = 'killfeed-item';
      const kCls = msg.killerTeam === 'alpha' ? 'kf-alpha' : 'kf-bravo';
      const vCls = msg.victimTeam === 'alpha' ? 'kf-alpha' : 'kf-bravo';
      const wpnShort = msg.weaponName === 'Explosive Barrel' ? 'Barrel' : msg.weaponName.split(' ')[0];
      item.innerHTML = `<span class="${kCls}">${escapeHtml(msg.killerName)}</span><span class="kf-wpn">${escapeHtml(wpnShort)}</span><span class="${vCls}">${escapeHtml(msg.victimName)}</span>`;
      feed.appendChild(item);
      while (feed.children.length > 24) feed.removeChild(feed.firstChild);
      feed.scrollTop = feed.scrollHeight;
    }

    showMatchResults(endMsg, myRow) {
      const banner = document.getElementById('result-banner');
      if (endMsg.winner === 'alpha') {
        banner.textContent = 'VICTORY';
        banner.className = 'result-banner victory';
      } else if (endMsg.winner === 'bravo') {
        banner.textContent = 'DEFEAT';
        banner.className = 'result-banner defeat';
      } else {
        banner.textContent = 'DRAW';
        banner.className = 'result-banner draw';
      }

      document.getElementById('res-score-alpha').textContent = endMsg.scoreAlpha;
      document.getElementById('res-score-bravo').textContent = endMsg.scoreBravo;

      const kills = myRow ? myRow.kills : 0;
      const deaths = myRow ? myRow.deaths : 0;
      document.getElementById('res-my-kills').textContent = kills;
      document.getElementById('res-my-deaths').textContent = deaths;
      document.getElementById('res-my-kd').textContent = deaths > 0 ? (kills / deaths).toFixed(2) : kills.toFixed(2);

      const localId = this.app.net.peerId || 'local';
      const tbody = document.getElementById('result-scoreboard-body');
      tbody.innerHTML = (endMsg.scoreboard || []).map(r => `
      <tr class="${r.id === localId ? 'row-self' : ''}">
        <td style="font-weight:700;color:${r.team === 'alpha' ? 'var(--neon-cyan)' : 'var(--neon-pink)'}">${escapeHtml(r.username)}</td>
        <td><span class="team-chip ${r.team}">${r.team.toUpperCase()}</span></td>
        <td style="color:var(--text-muted);">${escapeHtml(r.weapon)}</td>
        <td style="font-family:var(--font-mono);font-weight:800;">${r.kills}</td>
        <td style="font-family:var(--font-mono);">${r.deaths}</td>
      </tr>
    `).join('');

      document.getElementById('match-result-overlay').classList.remove('hidden');
    }

    showModal(title, message, buttons) {
      document.getElementById('modal-title').textContent = title;
      document.getElementById('modal-message').textContent = message;
      const actions = document.getElementById('modal-actions');
      actions.innerHTML = '';
      buttons.forEach(b => {
        const btn = document.createElement('button');
        btn.className = 'btn ' + (b.primary ? 'btn-primary' : '');
        btn.textContent = b.label;
        btn.addEventListener('click', () => {
          document.getElementById('modal-overlay').classList.add('hidden');
          if (b.onClick) b.onClick();
        });
        actions.appendChild(btn);
      });
      document.getElementById('modal-overlay').classList.remove('hidden');
    }

    toast(text, type = '') {
      const container = document.getElementById('toast-container');
      const el = document.createElement('div');
      el.className = 'toast ' + type;
      el.textContent = text;
      container.appendChild(el);
      setTimeout(() => { if (el.parentNode) el.remove(); }, 3400);
    }
  }


  ns.UIManager = UIManager;
})();
