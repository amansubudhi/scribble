/**
 * Scribble Multiplayer Server
 * Zero dependencies — uses only Node.js built-in modules.
 * Run: node server.js
 */
const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = process.env.PORT || 3001;

// ── HTTP: serve index.html ────────────────────────────────────────────────────
const httpServer = http.createServer((req, res) => {
  const file = path.join(__dirname, "index.html");
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(500);
      res.end("Missing index.html");
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(data);
  });
});

// ── WebSocket server (pure Node, RFC 6455) ────────────────────────────────────
const sockets = new Set();

httpServer.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
    .digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );

  socket.isAlive = true;
  sockets.add(socket);

  let buf = Buffer.alloc(0);

  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0],
        b1 = buf[1];
      const masked = !!(b1 & 0x80);
      let payLen = b1 & 0x7f;
      let offset = 2;
      if (payLen === 126) {
        if (buf.length < 4) break;
        payLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payLen === 127) {
        if (buf.length < 10) break;
        payLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      const total = offset + (masked ? 4 : 0) + payLen;
      if (buf.length < total) break;
      let payload;
      if (masked) {
        const mask = buf.slice(offset, offset + 4);
        payload = Buffer.from(buf.slice(offset + 4, total));
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      } else {
        payload = buf.slice(offset, total);
      }
      buf = buf.slice(total);
      const opcode = b0 & 0x0f;
      if (opcode === 8) {
        socket.destroy();
        break;
      }
      if (opcode === 9) {
        wsSend(socket, Buffer.alloc(0), 10);
        continue;
      } // pong
      if (opcode === 1 || opcode === 2) {
        try {
          onMessage(socket, JSON.parse(payload.toString()));
        } catch {}
      }
    }
  });

  socket.on("close", () => {
    sockets.delete(socket);
    onClose(socket);
  });
  socket.on("error", () => {
    sockets.delete(socket);
    onClose(socket);
  });
});

function wsSend(socket, data, opcode) {
  if (socket.destroyed) return;
  const payload = typeof data === "string" ? Buffer.from(data) : data;
  const op = opcode || 1;
  let header;
  if (payload.length < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | op;
    header[1] = payload.length;
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | op;
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | op;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  try {
    socket.write(Buffer.concat([header, payload]));
  } catch {}
}

function send(socket, obj) {
  wsSend(socket, JSON.stringify(obj));
}

function broadcast(room, obj, excludeSocket) {
  const data = JSON.stringify(obj);
  room.players.forEach((p) => {
    if (p.socket !== excludeSocket) wsSend(p.socket, data);
  });
}

// ── Word bank ─────────────────────────────────────────────────────────────────
const WORDS = {
  easy: [
    "ant",
    "bee",
    "cowboy hat",
    "drumstick",
    "eggplant",
    "feather",
    "globe",
    "hammer",
    "igloo",
    "jelly",
    "kite tail",
    "laddu",
    "magnet",
    "nest",
    "onion",
    "pumpkin",
    "quilt",
    "ring bell",
    "starfish",
    "teapot",
    "umbrella",
    "vase",
    "whistle",
    "xylophone",
    "yarn",
    "zebra",
    "anchor",
    "bucket hat",
    "cactus",
    "dice",
    "envelope",
    "flag",
    "guitar pick",
    "helmet visor",
    "ink bottle",
    "jar lid",
    "keychain",
    "lock",
    "mirror frame",
    "needle",
    "orange",
    "paint bucket",
    "quill",
    "rope coil",
    "stamp",
    "ticket",
    "utensil",
    "violin",
    "wallet",
    "zipper",
  ],

  medium: [
    "alligator",
    "buffalo",
    "chicken",
    "dolphin",
    "elephant",
    "flamingo",
    "goat",
    "hedgehog",
    "iguana",
    "jaguar",
    "kangaroo",
    "leopard",
    "meerkat",
    "night owl",
    "octopus",
    "penguin",
    "quokka",
    "raccoon",
    "seahorse",
    "turkey",
    "urchin",
    "vulture",
    "walrus",
    "yak",
    "ant hill",
    "bird nest",
    "campfire",
    "dog house",
    "egg carton",
    "fishing net",
    "garden pot",
    "honeycomb",
    "ice cube tray",
    "jigsaw piece",
    "key holder",
    "lamp shade",
    "mail bag",
    "note board",
    "oil can",
    "paint roller",
    "quartz stone",
    "rope ladder",
    "sack bag",
    "tool box",
    "utility pole",
    "water tank",
    "yard stick",
    "zoo cage",
  ],

  hard: [
    "armadillo",
    "beaver",
    "chameleon",
    "donkey",
    "eel",
    "falcon",
    "gorilla",
    "hyena",
    "ibis",
    "jackal",
    "koala",
    "lemur",
    "mole",
    "newt",
    "otter",
    "porcupine",
    "quail",
    "reindeer",
    "seal",
    "tapir",
    "uakari",
    "vicuna",
    "wombat",
    "xerus",
    "yakut horse",
    "zeppelin",
    "windmill",
    "waterfall",
    "volcano",
    "treehouse",
    "stone bridge",
    "sand dune",
    "rail track",
    "power tower",
    "old well",
    "mountain peak",
    "log cabin",
    "lighthouse",
    "lake shore",
    "iron gate",
    "hut roof",
    "garden fence",
    "farm barn",
    "dock pier",
    "cliff edge",
    "brick wall",
    "arch gate",
    "wooden cart",
    "metal chain",
    "glass bottle",
  ],

  expert: [
    "abacus",
    "barometer",
    "compass rose",
    "diving suit",
    "engine piston",
    "factory chimney",
    "gear wheel",
    "harbor dock",
    "ink pen set",
    "jewel box",
    "kitchen rack",
    "ladder truck",
    "machine cog",
    "naval ship",
    "oil rig",
    "pipe valve",
    "quarry pit",
    "rail engine",
    "signal tower",
    "tool shed",
    "utility cart",
    "valve wheel",
    "watch tower",
    "x ray box",
    "yard crane",
    "zinc bucket",
    "armor suit",
    "brick kiln",
    "cargo crate",
    "drill machine",
    "electric pole",
    "fuel tank",
    "gas cylinder",
    "hydraulic jack",
    "iron rod",
    "jet engine",
    "kettle drum",
    "lock system",
    "metal frame",
    "nut bolt",
    "oxygen tank",
    "plastic crate",
    "rope bridge",
    "steel beam",
    "traffic cone",
    "valley ridge",
    "water pump",
    "wood plank",
    "zip lock",
  ],
};

function pickWords() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const w1 = pick([...WORDS.easy, ...WORDS.medium]);
  const w2 = pick([...WORDS.medium, ...WORDS.hard]);
  const w3 = pick([...WORDS.hard, ...WORDS.expert]);
  const tier = (w) =>
    WORDS.easy.includes(w)
      ? "easy"
      : WORDS.medium.includes(w)
        ? "medium"
        : WORDS.hard.includes(w)
          ? "hard"
          : "expert";
  return [w1, w2 !== w1 ? w2 : pick(WORDS.medium), w3].map((w) => ({
    word: w,
    tier: tier(w),
  }));
}

// ── Game rooms ────────────────────────────────────────────────────────────────
const rooms = {};

function makeRoom(id) {
  return {
    id,
    players: [],
    phase: "waiting",
    drawerIdx: -1,
    word: null,
    wordTier: null,
    wordChoices: [],
    round: 0,
    maxRounds: 3,
    timeLeft: 0,
    timer: null,
    strokes: [],
    chat: [],
    guessed: new Set(),
    drawings: [],
  }; // drawings stores canvas snapshots per turn
}

function roomScores(room) {
  return room.players.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    score: p.score,
  }));
}

function addChat(room, text, isSystem, playerId) {
  const entry = {
    id: Date.now() + Math.random(),
    msg: text,
    isSystem,
    playerId,
  };
  room.chat.push(entry);
  if (room.chat.length > 120) room.chat.shift();
  broadcast(room, { type: "chat", ...entry });
}

function clearTimer(room) {
  if (room.timer) {
    clearInterval(room.timer);
    clearTimeout(room.timer);
    room.timer = null;
  }
}

function hint(word, timeLeft) {
  if (!word) return "";
  const elapsed = 80 - timeLeft;
  const reveal = Math.floor(elapsed / 20);
  const idxs = [...Array(word.length).keys()];
  for (let i = idxs.length - 1; i > 0; i--) {
    const j = (word.charCodeAt(i % word.length) + i) % (i + 1);
    [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
  }
  const shown = new Set(idxs.slice(0, reveal));
  return word
    .split("")
    .map((c, i) => (c === " " ? " " : shown.has(i) ? c : "_"))
    .join("");
}

function nextTurn(room) {
  room.drawerIdx++;
  if (room.drawerIdx >= room.players.length) {
    room.drawerIdx = 0;
    room.round++;
  }
  if (room.round >= room.maxRounds) {
    endGame(room);
    return;
  }
  startPicking(room);
}

function startPicking(room) {
  clearTimer(room);
  room.phase = "picking";
  room.strokes = [];
  room.guessed = new Set();
  room.word = null;
  room.wordTier = null;
  room.wordChoices = pickWords();
  const drawer = room.players[room.drawerIdx];
  if (!drawer) {
    endGame(room);
    return;
  }

  // Send phase to ALL players including drawer
  room.players.forEach((p) => {
    send(p.socket, {
      type: "phase",
      phase: "picking",
      drawerId: drawer.id,
      drawerName: drawer.name,
      strokes: [],
      guessedPlayers: [],
    });
  });
  // Then send word choices only to drawer
  send(drawer.socket, { type: "wordChoices", words: room.wordChoices });

  room.timeLeft = 15;
  broadcast(room, { type: "timer", timeLeft: 15 });
  room.timer = setInterval(() => {
    room.timeLeft--;
    broadcast(room, { type: "timer", timeLeft: room.timeLeft });
    if (room.timeLeft <= 0) {
      const auto =
        room.wordChoices[Math.floor(Math.random() * room.wordChoices.length)];
      startDrawing(room, auto.word, auto.tier);
    }
  }, 1000);
}

function startDrawing(room, word, tier) {
  clearTimer(room);
  room.word = word;
  room.wordTier = tier || "medium";
  room.phase = "drawing";
  room.timeLeft = 80;
  const drawer = room.players[room.drawerIdx];
  if (!drawer) {
    endGame(room);
    return;
  }

  // Send to ALL players
  room.players.forEach((p) => {
    if (p.id === drawer.id) {
      send(p.socket, {
        type: "drawing",
        word,
        tier: room.wordTier,
        timeLeft: 80,
        isDrawer: true,
      });
    } else {
      send(p.socket, {
        type: "drawing",
        wordLength: word.length,
        wordHint: word
          .split("")
          .map((c) => (c === " " ? " " : "_"))
          .join(""),
        tier: room.wordTier,
        timeLeft: 80,
        isDrawer: false,
      });
    }
  });

  room.timer = setInterval(() => {
    room.timeLeft--;
    broadcast(room, { type: "timer", timeLeft: room.timeLeft });
    const h = hint(room.word, room.timeLeft);
    room.players.forEach((p) => {
      if (p.id !== drawer.id && !room.guessed.has(p.id))
        send(p.socket, { type: "hint", hint: h });
    });
    if (room.timeLeft <= 0 || room.guessed.size >= room.players.length - 1)
      endRound(room);
  }, 1000);
}

function endRound(room) {
  clearTimer(room);
  room.phase = "roundEnd";
  const drawer = room.players[room.drawerIdx];
  if (drawer && room.guessed.size > 0)
    drawer.score += Math.round(room.guessed.size * 15);

  // ── Snapshot this turn's drawing ──────────────────────────────────────────
  if (drawer && room.word) {
    room.drawings.push({
      drawerId: drawer.id,
      drawerName: drawer.name,
      drawerAvatar: drawer.avatar,
      word: room.word,
      tier: room.wordTier || "medium",
      strokes: JSON.parse(JSON.stringify(room.strokes)), // deep copy
      guessCount: room.guessed.size,
      playerCount: room.players.length - 1,
    });
  }

  broadcast(room, {
    type: "roundEnd",
    word: room.word,
    scores: roomScores(room),
    guessedPlayers: [...room.guessed],
  });
  room.timer = setTimeout(() => nextTurn(room), 5500);
}

function endGame(room) {
  clearTimer(room);
  room.phase = "gameEnd";
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  broadcast(room, {
    type: "gameEnd",
    scores: sorted.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
    })),
    drawings: room.drawings, // full gallery of all turns
  });
}

// ── Message handler ───────────────────────────────────────────────────────────
const socketMeta = new Map(); // socket -> { player, room }

function onMessage(socket, msg) {
  if (msg.type === "join") {
    const rid = (msg.roomId || "MAIN").toUpperCase().trim();
    if (!rooms[rid]) rooms[rid] = makeRoom(rid);
    const room = rooms[rid];

    if (!["waiting", "gameEnd"].includes(room.phase)) {
      send(socket, {
        type: "error",
        msg: "Game in progress. Try a different room.",
      });
      return;
    }

    const player = {
      id: msg.playerId || crypto.randomBytes(8).toString("hex"),
      name: (msg.name || "Anon").slice(0, 16),
      avatar: msg.avatar || "🎨",
      score: 0,
      socket,
    };
    if (msg.rounds) room.maxRounds = Math.max(1, Math.min(5, +msg.rounds || 3));
    room.players.push(player);
    socketMeta.set(socket, { player, room });

    send(socket, { type: "joined", playerId: player.id, roomId: rid });
    send(socket, {
      type: "state",
      phase: room.phase,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
      })),
      drawerId: room.players[room.drawerIdx]?.id || null,
      drawerName: room.players[room.drawerIdx]?.name || null,
      round: room.round,
      maxRounds: room.maxRounds,
      timeLeft: room.timeLeft,
      strokes: room.strokes,
      chatMessages: room.chat.slice(-80),
      guessedPlayers: [...room.guessed],
    });
    broadcast(
      room,
      {
        type: "playerJoined",
        player: {
          id: player.id,
          name: player.name,
          avatar: player.avatar,
          score: 0,
        },
      },
      socket,
    );
    addChat(room, `${player.name} joined!`, true, null);
    return;
  }

  const meta = socketMeta.get(socket);
  if (!meta) return;
  const { player, room } = meta;

  if (msg.type === "startGame") {
    if (!["waiting", "gameEnd"].includes(room.phase)) return;
    if (room.players.length < 2) {
      send(socket, { type: "error", msg: "Need at least 2 players." });
      return;
    }
    room.round = 0;
    room.drawerIdx = -1;
    room.chat = [];
    room.strokes = [];
    room.drawings = [];
    room.players.forEach((p) => (p.score = 0));
    nextTurn(room);
    return;
  }

  if (msg.type === "pickWord") {
    if (room.phase !== "picking") return;
    const drawer = room.players[room.drawerIdx];
    if (!drawer || drawer.id !== player.id) return;
    const match = room.wordChoices.find((w) => w.word === msg.word);
    if (!match) return;
    startDrawing(room, match.word, match.tier);
    return;
  }

  if (msg.type === "draw") {
    if (room.phase !== "drawing") return;
    if (room.players[room.drawerIdx]?.id !== player.id) return;
    room.strokes = msg.strokes || [];
    broadcast(room, { type: "draw", strokes: room.strokes }, socket);
    return;
  }

  if (msg.type === "clearCanvas") {
    if (room.phase !== "drawing") return;
    if (room.players[room.drawerIdx]?.id !== player.id) return;
    room.strokes = [];
    broadcast(room, { type: "clearCanvas" });
    return;
  }

  if (msg.type === "chat") {
    const text = (msg.text || "").trim().slice(0, 120);
    if (!text) return;
    if (room.phase === "drawing") {
      const drawer = room.players[room.drawerIdx];
      const isDrawer = drawer?.id === player.id;
      const guessed = room.guessed.has(player.id);
      if (isDrawer) {
        addChat(room, `${player.name}: 🎨`, false, player.id);
        return;
      }
      if (guessed) {
        addChat(room, `${player.name}: ${text}`, false, player.id);
        return;
      }
      if (room.word) {
        const g = text.toLowerCase().replace(/[-\s]/g, "");
        const a = room.word.toLowerCase().replace(/[-\s]/g, "");
        if (g === a) {
          room.guessed.add(player.id);
          const bonus =
            { easy: 1, medium: 1.2, hard: 1.5, expert: 2 }[room.wordTier] || 1;
          const pts = Math.round(Math.max(10, room.timeLeft * 1.4) * bonus);
          player.score += pts;
          broadcast(room, {
            type: "guessed",
            playerId: player.id,
            playerName: player.name,
            points: pts,
            guessedPlayers: [...room.guessed],
            scores: roomScores(room),
          });
          addChat(room, `🎉 ${player.name} guessed the word!`, true, null);
          if (room.guessed.size >= room.players.length - 1) endRound(room);
          return;
        }
      }
    }
    addChat(room, `${player.name}: ${text}`, false, player.id);
  }
}

function onClose(socket) {
  const meta = socketMeta.get(socket);
  socketMeta.delete(socket);
  if (!meta) return;
  const { player, room } = meta;
  room.players = room.players.filter((p) => p.id !== player.id);
  addChat(room, `${player.name} left.`, true, null);
  broadcast(room, { type: "playerLeft", playerId: player.id });
  if (room.players.length === 0) {
    clearTimer(room);
    delete rooms[room.id];
    return;
  }
  if (["drawing", "picking"].includes(room.phase)) {
    if (!room.players[room.drawerIdx]) endRound(room);
  }
}

// ── Start ─────────────────────────────────────────────────────────────────────
httpServer.listen(PORT, "0.0.0.0", () => {
  let ip = "YOUR_IP";
  Object.values(os.networkInterfaces())
    .flat()
    .forEach((i) => {
      if (i.family === "IPv4" && !i.internal) ip = i.address;
    });
  console.log("\n🎨 Scribble Multiplayer — Running!\n");
  console.log(`   Local:   http://localhost:${PORT}`);
  console.log(`   Network: http://${ip}:${PORT}  ← Share this!\n`);
  console.log("   Keep this open while playing.\n");
});
