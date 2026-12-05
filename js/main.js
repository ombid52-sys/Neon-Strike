/* Application Entry Controller, Input Bindings & Bootstrap */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});
  const { GAME_CONFIG, StorageManager, AudioManager, TextureFactory, ModelFactory, LobbySceneManager, NetworkManager, LobbyManager, MatchManager, UIManager } = ns;

  class NeonStrikeApp {
    constructor() {
      this.state = 'lobby'; // 'lobby' | 'match'
      this.renderer = null;
      this.clock = new THREE.Clock();
      this.elapsed = 0;
      this.rafId = null;

      this.storage = new StorageManager();
      this.audio = new AudioManager(this.storage);
      this.textures = new TextureFactory();
      this.modelFactory = new ModelFactory(this.textures);

      this.initRenderer();
      this.lobbyScene = new LobbySceneManager(this.textures, this.modelFactory);
      this.net = new NetworkManager(this);
      this.lobby = new LobbyManager(this);
      this.match = new MatchManager(this);
      this.ui = new UIManager(this);

      this.bindGlobalInputs();
      this.applyGraphicsQuality();
      this.net.initAsHost();
      if (this.modelFactory && typeof this.modelFactory.preloadExternalModels === 'function') {
        this.modelFactory.preloadExternalModels(() => {
          if (this.state === 'lobby' && this.lobby && typeof this.lobby.refreshAll === 'function') {
            this.lobby.refreshAll();
          }
        });
      }
      this.startLoop();
    }

    initRenderer() {
      const container = document.getElementById('game-canvas-container');
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      if (THREE.sRGBEncoding) this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      container.appendChild(this.renderer.domElement);
    }

    applyGraphicsQuality() {
      const q = this.storage.data.settings.graphicsQuality;
      const dpr = window.devicePixelRatio || 1;
      if (q === 'low') {
        this.renderer.setPixelRatio(0.85);
        this.renderer.shadowMap.enabled = false;
      } else if (q === 'medium') {
        this.renderer.setPixelRatio(Math.min(dpr, 1.0));
        this.renderer.shadowMap.enabled = true;
      } else {
        this.renderer.setPixelRatio(Math.min(dpr, 1.25));
        this.renderer.shadowMap.enabled = true;
      }
    }

    requestStartMatch(modeId = null) {
      if (!this.net.isHost) return;
      const mode = modeId || this.lobby.selectedMode || 'cpc';
      this.lobby.selectedMode = mode;
      const modeCfg = (ns.GAME_CONFIG.GAME_MODES && ns.GAME_CONFIG.GAME_MODES[mode]) || { name: '5v5 Match' };
      const unreadyGuests = this.lobby.roster.filter(p => !p.isHost && !p.isReady);
      if (unreadyGuests.length > 0) {
        this.ui.showModal(
          'Squad Members Not Ready',
          `${unreadyGuests.length} player(s) have not marked Ready yet. Launch 5v5 ${modeCfg.name} anyway?`,
          [
            { label: 'Cancel', primary: false },
            { label: 'Launch Anyway', primary: true, onClick: () => this.startMatchAsHost(mode) }
          ]
        );
      } else {
        this.startMatchAsHost(mode);
      }
    }

    startMatchAsHost(mode = 'cpc') {
      const mapKey = mode === 'tdm' ? 'map_tdm' : 'map_cpc';
      if (this.modelFactory && typeof this.modelFactory.whenMapReady === 'function' && !this.modelFactory.isMapReady(mapKey)) {
        if (this.ui && typeof this.ui.toast === 'function') this.ui.toast('Preparing 3D arena geometry...', 'info');
        this.modelFactory.whenMapReady(mapKey, () => {
          this.state = 'match';
          this.match.startAsHost(this.lobby.roster, mode);
        });
        return;
      }
      this.state = 'match';
      this.match.startAsHost(this.lobby.roster, mode);
    }

    startMatchAsClient(entities, duration, mode = 'cpc') {
      const mapKey = mode === 'tdm' ? 'map_tdm' : 'map_cpc';
      if (this.modelFactory && typeof this.modelFactory.whenMapReady === 'function' && !this.modelFactory.isMapReady(mapKey)) {
        this.modelFactory.whenMapReady(mapKey, () => {
          this.state = 'match';
          this.match.startAsClient(entities, duration, mode);
        });
        return;
      }
      this.state = 'match';
      this.match.startAsClient(entities, duration, mode);
    }

    exitMatchToLobby(isDisconnect) {
      this.state = 'lobby';
      this.match.setPaused(false);
      this.match.disposeScene();
      document.getElementById('hud-live-scoreboard').classList.add('hidden');
      document.getElementById('match-result-overlay').classList.add('hidden');
      document.getElementById('respawn-overlay').classList.add('hidden');
      document.getElementById('mobile-controls').classList.add('hidden');
      this.ui.showMatchHUD(false);
      if (!isDisconnect) {
        // Preserve existing PeerJS party roster and reset guest ready flags
        if (this.net.isHost) {
          this.lobby.roster.forEach(p => { if (!p.isHost) p.isReady = false; });
          this.lobby.broadcastState();
        } else {
          this.lobby.localReady = false;
        }
        this.lobby.refreshAll();
      }
    }

    bindGlobalInputs() {
      // Resize
      window.addEventListener('resize', () => {
        const w = window.innerWidth, h = window.innerHeight;
        this.renderer.setSize(w, h);
        this.lobbyScene.camera.aspect = w / h;
        this.lobbyScene.camera.updateProjectionMatrix();
        if (this.match.camera) {
          this.match.camera.aspect = w / h;
          this.match.camera.updateProjectionMatrix();
        }
        if (this.ui && this.ui.activePanel) {
          this.ui.positionFloatingPanel(this.ui.activePanel);
        }
      });

      // Lobby character turntable drag
      let draggingLobby = false, lastX = 0;
      const canvas = this.renderer.domElement;
      canvas.addEventListener('pointerdown', (e) => {
        if (this.state === 'lobby') {
          draggingLobby = true;
          lastX = e.clientX;
        }
      });
      window.addEventListener('pointermove', (e) => {
        if (draggingLobby && this.state === 'lobby') {
          const dx = e.clientX - lastX;
          lastX = e.clientX;
          this.lobbyScene.targetOrbitYaw += dx * 0.008 * this.storage.data.settings.cameraSens;
        }
      });
      window.addEventListener('pointerup', () => { draggingLobby = false; });

      // Keyboard
      window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape') {
          if (this.state === 'lobby' && this.ui.activePanel) {
            this.ui.closePanel();
          } else if (this.state === 'match' && !this.match.isFinished) {
            this.match.setPaused(!this.match.isPaused);
          }
          return;
        }
        if (this.state !== 'match' || this.match.isPaused || this.match.isFinished) return;
        if (e.code === 'Tab') {
          e.preventDefault();
          document.getElementById('hud-live-scoreboard').classList.remove('hidden');
          this.match.renderLiveScoreboard();
          return;
        }
        this.match.keys[e.code] = true;
        if (e.code === 'Space') {
          this.match.pendingJump = true;
        }
        if ((e.code === 'KeyC' || e.code === 'ControlLeft') && !e.repeat) {
          this.match.crouchDown = !this.match.crouchDown;
        }
        if (e.code === 'KeyR') {
          if (this.net.isHost) this.match.triggerReloadById(this.net.peerId || 'local');
          else this.net.sendToHost({ type: 'PLAYER_RELOAD' });
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.code === 'Tab') {
          document.getElementById('hud-live-scoreboard').classList.add('hidden');
        }
        this.match.keys[e.code] = false;
      });

      // Mouse aim & shoot in match
      window.addEventListener('mousemove', (e) => {
        if (this.state !== 'match' || this.match.isPaused || this.match.isFinished) return;
        if (!document.pointerLockElement && !this.match.isTouchMode()) return;
        const s = this.storage.data.settings;
        const adsMul = this.match.adsDown ? (s.adsSens || 0.6) : 1.0;
        const sens = 0.0022 * s.mouseSens * adsMul;
        const invY = s.invertY ? -1 : 1;
        this.match.yaw -= e.movementX * sens;
        this.match.pitch = Math.max(-0.85, Math.min(0.62, this.match.pitch - e.movementY * sens * invY));
      });

      window.addEventListener('mousedown', (e) => {
        if (this.state !== 'match' || this.match.isPaused || this.match.isFinished) return;
        if (!document.pointerLockElement && !this.match.isTouchMode()) return;
        if (e.button === 0) this.match.mouseDown = true;
        if (e.button === 2) this.match.adsDown = true;
      });

      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.match.mouseDown = false;
        if (e.button === 2) this.match.adsDown = false;
      });

      window.addEventListener('contextmenu', (e) => {
        if (this.state === 'match') e.preventDefault();
      });

      document.addEventListener('pointerlockchange', () => {
        const locked = document.pointerLockElement === this.renderer.domElement;
        this.match.pointerLocked = locked;
        if (this.state === 'match' && !locked && !this.match.isFinished && !this.match.isTouchMode()) {
          this.match.setPaused(true);
        }
      });

      // Mobile Touch Controls
      this.bindMobileControls();
    }

    bindMobileControls() {
      const joyZone = document.getElementById('m-joy-zone');
      const joyKnob = document.getElementById('m-joy-knob');
      let joyTouchId = null;

      const updateJoy = (t) => {
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxR = rect.width * 0.38;
        let dx = t.clientX - cx;
        let dy = t.clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.match.mobileMove.x = dx / maxR;
        this.match.mobileMove.y = dy / maxR;
      };

      joyZone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (joyTouchId !== null) return;
        const t = e.changedTouches[0];
        joyTouchId = t.identifier;
        updateJoy(t);
      }, { passive: false });

      joyZone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === joyTouchId) updateJoy(t);
        }
      }, { passive: false });

      const resetJoy = (e) => {
        if (e && e.changedTouches) {
          let matched = false;
          for (const t of e.changedTouches) {
            if (t.identifier === joyTouchId) matched = true;
          }
          if (!matched) return;
        }
        joyTouchId = null;
        joyKnob.style.transform = 'translate(0px, 0px)';
        this.match.mobileMove.x = 0;
        this.match.mobileMove.y = 0;
      };
      joyZone.addEventListener('touchend', resetJoy);
      joyZone.addEventListener('touchcancel', resetJoy);

      // Aim drag zone
      const aimZone = document.getElementById('m-aim-zone');
      let aimId = null, aimLastX = 0, aimLastY = 0;
      aimZone.addEventListener('touchstart', (e) => {
        if (aimId !== null) return;
        const t = e.changedTouches[0];
        aimId = t.identifier;
        aimLastX = t.clientX;
        aimLastY = t.clientY;
      }, { passive: true });
      aimZone.addEventListener('touchmove', (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === aimId) {
            const s = this.storage.data.settings;
            const adsMul = this.match.adsDown ? (s.adsSens || 0.6) : 1.0;
            const sens = 0.0055 * s.cameraSens * adsMul;
            const invY = s.invertY ? -1 : 1;
            this.match.yaw -= (t.clientX - aimLastX) * sens;
            this.match.pitch = Math.max(-0.85, Math.min(0.62, this.match.pitch - (t.clientY - aimLastY) * sens * invY));
            aimLastX = t.clientX;
            aimLastY = t.clientY;
          }
        }
      }, { passive: true });
      const clearAim = (e) => {
        if (e && e.changedTouches) {
          for (const t of e.changedTouches) {
            if (t.identifier === aimId) aimId = null;
          }
        } else {
          aimId = null;
        }
      };
      aimZone.addEventListener('touchend', clearAim);
      aimZone.addEventListener('touchcancel', clearAim);

      const bindHold = (id, onStart, onEnd) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('touchstart', (e) => { e.preventDefault(); this.audio.unlock(); onStart(); }, { passive: false });
        el.addEventListener('touchend', (e) => { e.preventDefault(); onEnd(); }, { passive: false });
        el.addEventListener('touchcancel', onEnd);
        el.addEventListener('mousedown', (e) => { e.preventDefault(); this.audio.unlock(); onStart(); });
        el.addEventListener('mouseup', (e) => { e.preventDefault(); onEnd(); });
        el.addEventListener('mouseleave', onEnd);
      };

      bindHold('m-btn-shoot', () => { this.match.mouseDown = true; }, () => { this.match.mouseDown = false; });
      bindHold('m-btn-shoot-left', () => { this.match.mouseDown = true; }, () => { this.match.mouseDown = false; });
      bindHold('m-btn-ads', () => { this.match.adsDown = !this.match.adsDown; }, () => { });
      bindHold('m-btn-jump', () => { this.match.mobileJump = true; }, () => { });
      bindHold('m-btn-crouch', () => { this.match.crouchDown = !this.match.crouchDown; }, () => { });
      bindHold('m-btn-sprint', () => { this.match.mobileSprint = !this.match.mobileSprint; }, () => { });
      bindHold('m-btn-reload', () => {
        if (this.net.isHost) this.match.triggerReloadById(this.net.peerId || 'local');
        else this.net.sendToHost({ type: 'PLAYER_RELOAD' });
      }, () => { });
    }

    startLoop() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      let fpsFrames = 0, fpsTimer = 0;
      const tick = () => {
        this.rafId = requestAnimationFrame(tick);
        if (document.hidden) {
          this.clock.getDelta();
          return;
        }
        const dt = Math.min(0.05, this.clock.getDelta());
        this.elapsed += dt;

        if (this.state === 'match' && this.storage.data.settings.showFps) {
          fpsFrames++;
          fpsTimer += dt;
          if (fpsTimer >= 0.4) {
            const fpsEl = document.getElementById('hud-fps-badge');
            if (fpsEl) fpsEl.textContent = `${Math.round(fpsFrames / fpsTimer)} FPS`;
            fpsFrames = 0;
            fpsTimer = 0;
          }
        }

        if (this.state === 'lobby') {
          this.lobbyScene.update(dt, this.elapsed);
          this.renderer.render(this.lobbyScene.scene, this.lobbyScene.camera);
        } else if (this.state === 'match' && this.match.scene) {
          this.match.update(dt);
          this.renderer.render(this.match.scene, this.match.camera);
        }
      };
      tick();
    }
  }

  /* =========================================================================
     13. BOOTSTRAP & ENVIRONMENT CHECK
     ========================================================================= */
  window.addEventListener('load', () => {
    const showFatal = (msg) => {
      document.getElementById('fatal-error-msg').textContent = msg;
      document.getElementById('fatal-error-screen').classList.remove('hidden');
    };

    // Check WebGL
    try {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
      if (!gl) {
        showFatal('WebGL is not supported or is disabled in your browser.');
        return;
      }
    } catch (e) {
      showFatal('Failed to initialize WebGL graphics context.');
      return;
    }

    // Check Three.js
    if (typeof THREE === 'undefined') {
      showFatal('Three.js failed to load from CDN. Please verify your internet connection and reload.');
      return;
    }

    window.NEON_STRIKE = new NeonStrikeApp();
  });

  ns.NeonStrikeApp = NeonStrikeApp;
})();
