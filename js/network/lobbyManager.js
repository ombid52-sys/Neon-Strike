/* Squad Roster State & Ready Synchronization */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});
  const { GAME_CONFIG } = ns;

  class LobbyManager {
    constructor(app) {
      this.app = app;
      this.roster = [];
      this.hostCode = '';
      this.localReady = false;
      this.selectedMode = 'cpc';
    }

    getLocalPlayerData() {
      const p = this.app.storage.data.profile;
      const l = this.app.storage.data.loadout;
      return {
        peerId: this.app.net.peerId || 'local',
        username: p.username,
        playerId: p.playerId,
        avatarId: p.avatarId,
        characterId: l.characterId,
        weaponId: l.weaponId,
        isHost: this.app.net.isHost,
        isReady: this.app.net.isHost ? true : this.localReady
      };
    }

    initLocalAsHost(hostId) {
      this.hostCode = hostId;
      this.localReady = true;
      this.roster = [this.getLocalPlayerData()];
      this.refreshAll();
    }

    addOrUpdatePlayer(playerObj) {
      const idx = this.roster.findIndex(p => p.peerId === playerObj.peerId);
      if (idx >= 0) this.roster[idx] = playerObj;
      else this.roster.push(playerObj);
      this.broadcastState();
      this.refreshAll();
    }

    updateRemotePlayer(peerId, patch) {
      const p = this.roster.find(x => x.peerId === peerId);
      if (!p) return;
      const allowed = ['username', 'avatarId', 'characterId', 'weaponId', 'isReady'];
      allowed.forEach(k => {
        if (patch[k] !== undefined) p[k] = patch[k];
      });
      this.broadcastState();
      this.refreshAll();
    }

    removePlayer(peerId) {
      const idx = this.roster.findIndex(p => p.peerId === peerId);
      if (idx < 0) return;
      const removed = this.roster.splice(idx, 1)[0];
      this.app.ui.toast(`${removed.username} left the squad.`);
      this.broadcastState();
      this.refreshAll();
    }

    syncLocalChanges() {
      const local = this.getLocalPlayerData();
      if (this.app.net.isHost) {
        const idx = this.roster.findIndex(p => p.peerId === local.peerId);
        if (idx >= 0) this.roster[idx] = local;
        else this.roster.unshift(local);
        this.broadcastState();
        this.refreshAll();
      } else {
        this.app.net.sendToHost({
          type: 'UPDATE_PLAYER',
          patch: {
            username: local.username,
            avatarId: local.avatarId,
            characterId: local.characterId,
            weaponId: local.weaponId
          }
        });
        // Optimistically update local copy in roster
        const me = this.roster.find(p => p.peerId === local.peerId);
        if (me) Object.assign(me, local);
        this.refreshAll();
      }
    }

    toggleGuestReady() {
      if (this.app.net.isHost) return;
      this.localReady = !this.localReady;
      this.app.audio.playUI('ready');
      this.app.net.sendToHost({ type: 'SET_READY', isReady: this.localReady });
      const me = this.roster.find(p => p.peerId === this.app.net.peerId);
      if (me) me.isReady = this.localReady;
      this.refreshAll();
    }

    applySyncedRoster(roster, hostCode, mode = null) {
      this.roster = roster;
      this.hostCode = hostCode;
      if (mode && GAME_CONFIG.GAME_MODES[mode]) this.selectedMode = mode;
      const me = roster.find(p => p.peerId === this.app.net.peerId);
      if (me) this.localReady = !!me.isReady;
      this.refreshAll();
    }

    setMode(modeId) {
      if (!this.app.net.isHost) return;
      if (!GAME_CONFIG.GAME_MODES[modeId]) return;
      if (this.selectedMode === modeId) return;
      this.selectedMode = modeId;
      this.broadcastState();
      this.refreshAll();
    }

    broadcastState() {
      if (!this.app.net.isHost) return;
      this.app.net.broadcast({
        type: 'LOBBY_STATE',
        hostCode: this.hostCode,
        mode: this.selectedMode,
        roster: this.roster
      });
    }

    refreshAll() {
      this.app.ui.renderLobbyHUD();
      this.app.lobbyScene.syncRoster(this.roster, this.app.net.peerId || 'local');
      if (this.app.ui.activePanel === 'battle') {
        this.app.ui.renderPanelContent(this.app.ui.activePanel);
      }
    }
  }

  ns.LobbyManager = LobbyManager;
})();
