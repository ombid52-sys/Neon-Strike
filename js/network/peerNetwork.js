/* PeerJS Host-Authoritative WebRTC P2P Networking */
(() => {
  'use strict';
  const ns = (window.NeonStrike = window.NeonStrike || {});
  const { GAME_CONFIG } = ns;

  class NetworkManager {
    constructor(app) {
      this.app = app;
      this.peer = null;
      this.peerId = null;
      this.isHost = true;
      this.hostConn = null; // Used when guest
      this.guestConns = new Map(); // peerId -> DataConnection (used when host)
      this.status = 'init';
      this.retryCount = 0;
      this.joinTimeout = null;
    }

    generateCode() {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let out = 'NS';
      for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
      return out;
    }

    initAsHost() {
      this.cleanupConnections();
      this.isHost = true;
      this.status = 'connecting';
      this.app.ui.updateNetworkStatus('connecting', 'Creating Lobby...');

      if (typeof Peer === 'undefined') {
        this.status = 'error';
        this.app.ui.updateNetworkStatus('error', 'PeerJS Unavailable');
        this.app.ui.toast('PeerJS CDN failed to load. Solo mode against bots still works.', 'error');
        this.peerId = 'LOCAL-' + this.generateCode();
        this.app.lobby.initLocalAsHost(this.peerId);
        return;
      }

      const tryId = this.generateCode();
      try {
        this.peer = new Peer(tryId, { debug: 0 });
      } catch (err) {
        this.status = 'error';
        this.app.ui.updateNetworkStatus('error', 'P2P Init Failed');
        this.peerId = 'LOCAL-' + tryId;
        this.app.lobby.initLocalAsHost(this.peerId);
        return;
      }

      this.peer.on('open', (id) => {
        this.peerId = id;
        this.retryCount = 0;
        this.status = 'online';
        this.app.ui.updateNetworkStatus('online', `HOST · ${id}`);
        this.app.lobby.initLocalAsHost(id);
      });

      this.peer.on('connection', (conn) => {
        this.handleIncomingGuest(conn);
      });

      this.peer.on('error', (err) => {
        if (err && err.type === 'unavailable-id' && this.retryCount < 5) {
          this.retryCount++;
          try { this.peer.destroy(); } catch (e) { }
          this.initAsHost();
          return;
        }
        if (err && err.type === 'peer-unavailable') {
          clearTimeout(this.joinTimeout);
          this.app.ui.toast('Lobby code not found. Check the code and try again.', 'error');
          this.returnToOwnHost();
          return;
        }
        this.status = 'error';
        this.app.ui.updateNetworkStatus('error', 'P2P Offline');
        if (!this.peerId) {
          this.peerId = 'LOCAL-' + tryId;
          this.app.lobby.initLocalAsHost(this.peerId);
        }
      });
    }

    handleIncomingGuest(conn) {
      if (!this.isHost) {
        conn.on('open', () => {
          conn.send({ type: 'REJECT', reason: 'Target player is not a lobby host.' });
          setTimeout(() => conn.close(), 200);
        });
        return;
      }

      conn.on('open', () => {
        if (this.app.state === 'match') {
          conn.send({ type: 'REJECT', reason: 'Match is already in progress.' });
          setTimeout(() => conn.close(), 250);
          return;
        }
        if (this.app.lobby.roster.length >= GAME_CONFIG.MAX_HUMANS) {
          conn.send({ type: 'REJECT', reason: 'Lobby is full (maximum 5 human players).' });
          setTimeout(() => conn.close(), 250);
          return;
        }
        this.guestConns.set(conn.peer, conn);
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        this.onHostReceiveMessage(conn, msg);
      });

      conn.on('close', () => {
        this.guestConns.delete(conn.peer);
        this.app.lobby.removePlayer(conn.peer);
        if (this.app.state === 'match') {
          this.app.match.handlePlayerDisconnect(conn.peer);
        }
      });

      conn.on('error', () => {
        this.guestConns.delete(conn.peer);
        this.app.lobby.removePlayer(conn.peer);
      });
    }

    joinLobby(rawCode) {
      const code = (rawCode || '').trim().toUpperCase();
      if (!code || code.length < 4) {
        this.app.ui.toast('Enter a valid lobby invite code.', 'error');
        return;
      }
      if (code === this.peerId) {
        this.app.ui.toast('You are already in this lobby.', 'error');
        return;
      }
      if (typeof Peer === 'undefined') {
        this.app.ui.toast('PeerJS is not loaded in this environment.', 'error');
        return;
      }

      this.cleanupConnections();
      this.isHost = false;
      this.status = 'connecting';
      this.app.ui.updateNetworkStatus('connecting', `Joining ${code}...`);

      const myTempId = 'G' + this.generateCode();
      this.peer = new Peer(myTempId, { debug: 0 });

      clearTimeout(this.joinTimeout);
      this.joinTimeout = setTimeout(() => {
        if (!this.hostConn || !this.hostConn.open) {
          this.app.ui.toast('Connection timed out. Lobby code may be invalid or host offline.', 'error');
          this.returnToOwnHost();
        }
      }, 10000);

      this.peer.on('open', (id) => {
        this.peerId = id;
        const conn = this.peer.connect(code, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          clearTimeout(this.joinTimeout);
          this.status = 'online';
          this.app.ui.updateNetworkStatus('online', `SQUAD · ${code}`);
          const p = this.app.storage.data.profile;
          const l = this.app.storage.data.loadout;
          conn.send({
            type: 'JOIN_REQ',
            player: {
              peerId: id,
              username: p.username,
              playerId: p.playerId,
              avatarId: p.avatarId,
              characterId: l.characterId,
              weaponId: l.weaponId
            }
          });
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          this.onGuestReceiveMessage(msg);
        });

        conn.on('close', () => {
          if (!this.isHost) {
            this.handleHostLost('The host disconnected from the lobby.');
          }
        });

        conn.on('error', () => {
          if (!this.isHost) {
            this.handleHostLost('Lost connection to the host.');
          }
        });
      });

      this.peer.on('error', (err) => {
        clearTimeout(this.joinTimeout);
        const msg = err && err.type === 'peer-unavailable'
          ? `Lobby "${code}" was not found.`
          : 'Failed to connect to lobby.';
        this.app.ui.toast(msg, 'error');
        this.returnToOwnHost();
      });
    }

    handleHostLost(reason) {
      clearTimeout(this.joinTimeout);
      if (this.app.state === 'match') {
        this.app.exitMatchToLobby(true);
      }
      this.app.ui.showModal('Connection Lost', reason + ' Returning you to a fresh lobby.', [
        { label: 'OK', primary: true, onClick: () => { } }
      ]);
      this.returnToOwnHost();
    }

    returnToOwnHost() {
      this.cleanupConnections();
      this.initAsHost();
    }

    cleanupConnections() {
      clearTimeout(this.joinTimeout);
      this.guestConns.forEach(c => { try { c.close(); } catch (e) { } });
      this.guestConns.clear();
      if (this.hostConn) { try { this.hostConn.close(); } catch (e) { } this.hostConn = null; }
      if (this.peer) { try { this.peer.destroy(); } catch (e) { } this.peer = null; }
    }

    broadcast(msg) {
      if (!this.isHost) return;
      this.guestConns.forEach(conn => {
        if (conn.open) {
          try { conn.send(msg); } catch (e) { }
        }
      });
    }

    sendToHost(msg) {
      if (this.isHost) return;
      if (this.hostConn && this.hostConn.open) {
        try { this.hostConn.send(msg); } catch (e) { }
      }
    }

    onHostReceiveMessage(conn, msg) {
      switch (msg.type) {
        case 'JOIN_REQ': {
          if (this.app.lobby.roster.length >= GAME_CONFIG.MAX_HUMANS) {
            conn.send({ type: 'REJECT', reason: 'Lobby is full (5/5 players).' });
            setTimeout(() => conn.close(), 200);
            return;
          }
          const pl = msg.player || {};
          this.app.lobby.addOrUpdatePlayer({
            peerId: conn.peer,
            username: String(pl.username || 'Guest').slice(0, 18),
            playerId: String(pl.playerId || 'NS-GUEST'),
            avatarId: pl.avatarId || 'av1',
            characterId: pl.characterId || 'vanguard',
            weaponId: pl.weaponId || 'scar',
            isHost: false,
            isReady: false
          });
          this.app.ui.toast(`${String(pl.username || 'Guest').slice(0, 18)} joined the squad!`, 'success');
          this.app.audio.playUI('ready');
          break;
        }
        case 'UPDATE_PLAYER': {
          this.app.lobby.updateRemotePlayer(conn.peer, msg.patch || {});
          break;
        }
        case 'SET_READY': {
          this.app.lobby.updateRemotePlayer(conn.peer, { isReady: !!msg.isReady });
          break;
        }
        case 'PLAYER_INPUT': {
          if (this.app.state === 'match') {
            this.app.match.receiveGuestInput(conn.peer, msg.input);
          }
          break;
        }
        case 'PLAYER_RELOAD': {
          if (this.app.state === 'match') {
            this.app.match.triggerReloadById(conn.peer);
          }
          break;
        }
        case 'GUEST_LEAVE_MATCH': {
          if (this.app.state === 'match') {
            this.app.match.handlePlayerDisconnect(conn.peer);
          }
          break;
        }
      }
    }

    onGuestReceiveMessage(msg) {
      switch (msg.type) {
        case 'REJECT': {
          this.app.ui.showModal('Unable to Join', msg.reason || 'Connection rejected by host.', [
            { label: 'OK', primary: true, onClick: () => { } }
          ]);
          this.returnToOwnHost();
          break;
        }
        case 'LOBBY_STATE': {
          this.app.lobby.applySyncedRoster(msg.roster || [], msg.hostCode || '', msg.mode || null);
          break;
        }
        case 'START_MATCH': {
          this.app.startMatchAsClient(msg.entities || [], msg.duration || GAME_CONFIG.MATCH_DURATION, msg.mode || 'cpc');
          break;
        }
        case 'MATCH_SNAPSHOT': {
          if (this.app.state === 'match') {
            this.app.match.applySnapshot(msg);
          }
          break;
        }
        case 'SHOT_FX': {
          if (this.app.state === 'match') {
            this.app.match.spawnShotFX(msg.from, msg.to, msg.color, msg.modelType, msg.shooterId, msg.hitType);
          }
          break;
        }
        case 'KILL_EVENT': {
          if (this.app.state === 'match') {
            this.app.match.onKillEvent(msg);
          }
          break;
        }
        case 'HIT_CONFIRM': {
          if (this.app.state === 'match') {
            this.app.ui.flashHitmarker(!!msg.isKill, !!msg.isHead);
            this.app.audio.playHit(!!msg.isKill, !!msg.isHead);
            if (msg.dmg && msg.hitPos && this.app.match.camera) {
              this.app.ui.spawnDamageNumber(
                new THREE.Vector3(msg.hitPos[0], msg.hitPos[1], msg.hitPos[2]),
                msg.dmg, !!msg.isHead, this.app.match.camera
              );
            }
          }
          break;
        }
        case 'BARREL_BOOM': {
          if (this.app.state === 'match') {
            this.app.match.onBarrelBoom(msg.id, msg.x, msg.y, msg.z);
          }
          break;
        }
        case 'BARREL_RESPAWN': {
          if (this.app.state === 'match') {
            this.app.match.onBarrelRespawn(msg.id);
          }
          break;
        }
        case 'MATCH_END': {
          if (this.app.state === 'match') {
            this.app.match.finishMatch(msg);
          }
          break;
        }
        case 'RETURN_LOBBY': {
          if (this.app.state === 'match') {
            this.app.exitMatchToLobby(false);
          }
          break;
        }
      }
    }
  }


  ns.NetworkManager = NetworkManager;
})();
