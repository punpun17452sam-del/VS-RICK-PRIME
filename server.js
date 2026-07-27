// ============================================================================
// Rick Prime Fight - Multiplayer Room Server
// ----------------------------------------------------------------------------
// Handles: room creation/joining by 4-digit code, syncing player positions,
// syncing combat actions (shoot/knife/stun), and running the Rick Prime AI
// on the server so both players see the exact same boss behavior.
// ============================================================================

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.get('/', (req, res) => {
  res.send('Rick Prime multiplayer server is running.');
});

// ---------------------------------------------------------------------------
// Room state
// ---------------------------------------------------------------------------
// rooms[code] = {
//   code, players: { [socketId]: { slot: 1|2, x, y, facing, hp, name } },
//   started: bool,
//   boss: { hp, hpMax, phase, x, facing, targetSlot },
//   bossTimer: interval handle
// }
const rooms = {};

const ARENA_W = 1180;
const GROUND_MIN = 20;
const GROUND_MAX = ARENA_W - 20 - 64;

function makeRoomCode() {
  let code;
  do {
    code = String(Math.floor(1000 + Math.random() * 9000));
  } while (rooms[code]);
  return code;
}

function bossMaxHpForPhase(phase) {
  if (phase === 1) return 200;
  if (phase === 2) return 250;
  return 300;
}

function publicRoomState(room) {
  return {
    code: room.code,
    started: room.started,
    players: Object.values(room.players).map(p => ({
      slot: p.slot, x: p.x, y: p.y, facing: p.facing, hp: p.hp, hpMax: p.hpMax, name: p.name, alive: p.hp > 0
    })),
    boss: room.boss
  };
}

function broadcastState(room) {
  io.to(room.code).emit('state', publicRoomState(room));
}

// Pick which player (slot) Rick Prime should target next.
// Alternates targets, but always attacks whichever player is alive if the other is down.
function pickTarget(room) {
  const alive = Object.values(room.players).filter(p => p.hp > 0);
  if (alive.length === 0) return null;
  if (alive.length === 1) return alive[0].slot;

  // Alternate based on last target
  const last = room.boss.targetSlot;
  const next = alive.find(p => p.slot !== last);
  return next ? next.slot : alive[0].slot;
}

// Server-authoritative Rick Prime attack loop.
// Every cooldown window, Rick Prime picks a target and fires an attack event;
// clients render the animation/telegraph and locally resolve dodge/hit for
// their own player only if they are the target.
function startBossAI(room) {
  function tick() {
    if (!room.started) return;
    const targetSlot = pickTarget(room);
    if (targetSlot == null) return; // both dead, stop

    room.boss.targetSlot = targetSlot;

    // Randomly choose an attack type available for the current phase.
    const attacks = ['shoot', 'knife'];
    if (room.boss.phase >= 1) attacks.push('blink'); // melee blink-punch always available
    const attack = attacks[Math.floor(Math.random() * attacks.length)];

    io.to(room.code).emit('bossAttack', {
      attack,
      targetSlot,
      phase: room.boss.phase
    });

    // schedule next attack; gets faster each phase
    const baseCd = room.boss.phase === 1 ? 3200 : room.boss.phase === 2 ? 2400 : 1700;
    const jitter = Math.random() * 900;
    room.bossTimer = setTimeout(tick, baseCd + jitter);
  }

  room.bossTimer = setTimeout(tick, 2500);
}

function stopBossAI(room) {
  if (room.bossTimer) clearTimeout(room.bossTimer);
  room.bossTimer = null;
}

// ---------------------------------------------------------------------------
// Socket handlers
// ---------------------------------------------------------------------------
io.on('connection', (socket) => {

  socket.on('createRoom', ({ name }) => {
    const code = makeRoomCode();
    const room = {
      code,
      players: {},
      started: false,
      boss: {
        hp: bossMaxHpForPhase(1),
        hpMax: bossMaxHpForPhase(1),
        phase: 1,
        x: GROUND_MAX - 40,
        facing: -1,
        targetSlot: 1
      },
      bossTimer: null
    };
    room.players[socket.id] = {
      slot: 1, x: 90, y: 0, facing: 1, hp: 200, hpMax: 200, name: name || 'Player 1'
    };
    rooms[code] = room;
    socket.join(code);
    socket.data.roomCode = code;
    socket.emit('roomCreated', { code, slot: 1 });
    broadcastState(room);
  });

  socket.on('joinRoom', ({ code, name }) => {
    const room = rooms[code];
    if (!room) {
      socket.emit('joinError', { message: 'ไม่พบห้องนี้ ตรวจสอบเลขห้องอีกครั้ง' });
      return;
    }
    const count = Object.keys(room.players).length;
    if (count >= 2) {
      socket.emit('joinError', { message: 'ห้องนี้เต็มแล้ว (2 คน)' });
      return;
    }
    room.players[socket.id] = {
      slot: 2, x: GROUND_MIN + 40, y: 0, facing: -1, hp: 200, hpMax: 200, name: name || 'Player 2'
    };
    socket.join(code);
    socket.data.roomCode = code;
    socket.emit('roomJoined', { code, slot: 2 });
    io.to(code).emit('playerJoined', { slot: 2, name: room.players[socket.id].name });
    broadcastState(room);
  });

  socket.on('startGame', () => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room) return;
    if (Object.keys(room.players).length < 2) {
      socket.emit('joinError', { message: 'ต้องมีผู้เล่นครบ 2 คนก่อนเริ่มเกม' });
      return;
    }
    room.started = true;
    room.boss.hp = bossMaxHpForPhase(1);
    room.boss.hpMax = bossMaxHpForPhase(1);
    room.boss.phase = 1;
    Object.values(room.players).forEach(p => { p.hp = p.hpMax; });
    io.to(code).emit('gameStarted');
    broadcastState(room);
    startBossAI(room);
  });

  // Player movement sync (positions only; each client simulates its own physics)
  socket.on('move', ({ x, y, facing }) => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room || !room.players[socket.id]) return;
    const p = room.players[socket.id];
    p.x = x; p.y = y; p.facing = facing;
    socket.to(code).emit('peerMove', { slot: p.slot, x, y, facing });
  });

  // Player attacks Rick Prime (shoot / knife / stun) with a damage amount
  // already computed client-side (charge multiplier etc.) — server just
  // applies it authoritatively so both clients see the same boss HP.
  socket.on('attackBoss', ({ damage, kind }) => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room || !room.started) return;
    room.boss.hp = Math.max(0, room.boss.hp - damage);
    io.to(code).emit('bossHit', { damage, kind, hp: room.boss.hp, hpMax: room.boss.hpMax, by: room.players[socket.id].slot });

    if (room.boss.hp <= 0) {
      if (room.boss.phase < 3) {
        room.boss.phase += 1;
        room.boss.hpMax = bossMaxHpForPhase(room.boss.phase);
        room.boss.hp = room.boss.hpMax;
        io.to(code).emit('bossPhaseChange', { phase: room.boss.phase, hpMax: room.boss.hpMax });
      } else {
        room.started = false;
        stopBossAI(room);
        io.to(code).emit('victory');
      }
    }
  });

  // A player reports taking damage from Rick Prime's attack (after their own
  // client resolved dodge/QTE locally). Server applies and broadcasts.
  socket.on('playerHit', ({ damage }) => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room || !room.players[socket.id]) return;
    const p = room.players[socket.id];
    p.hp = Math.max(0, p.hp - damage);
    io.to(code).emit('playerDamaged', { slot: p.slot, hp: p.hp, hpMax: p.hpMax });

    const allDown = Object.values(room.players).every(pl => pl.hp <= 0);
    if (allDown) {
      room.started = false;
      stopBossAI(room);
      io.to(code).emit('defeat');
    }
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    const room = rooms[code];
    if (!room) return;
    const leftSlot = room.players[socket.id] ? room.players[socket.id].slot : null;
    delete room.players[socket.id];
    io.to(code).emit('playerLeft', { slot: leftSlot });

    if (Object.keys(room.players).length === 0) {
      stopBossAI(room);
      delete rooms[code];
    } else {
      room.started = false;
      stopBossAI(room);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('Rick Prime multiplayer server listening on port ' + PORT);
});
