import express from "express";
import http from "node:http";
import crypto from "node:crypto";
import { Server } from "socket.io";
import pg from "pg";

const { Pool } = pg;
const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is required. Configure a PostgreSQL database before starting.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "disable" ? false : { rejectUnauthorized: false }
});

const app = express();
app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, service: "para-imparatorlugu" }));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, credentials: true } });

const STARTING_CASH = 10000;
const MAX_PLAYERS = 4;
const MAX_ROUNDS = 10;
const choices = ["property", "stocks", "startup", "gold", "bank"];
const labels = {
  property: "Gayrimenkul",
  stocks: "Borsa",
  startup: "Girişimcilik",
  gold: "Altın",
  bank: "Banka"
};

await pool.query(`
  CREATE TABLE IF NOT EXISTS game_rooms (
    code TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'lobby',
    round INTEGER NOT NULL DEFAULT 0,
    state JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`);

function roomCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}
function safeName(value) {
  return String(value || "").trim().replace(/[<>]/g, "").slice(0, 20) || "Oyuncu";
}
function publicState(state) {
  return {
    code: state.code,
    status: state.status,
    round: state.round,
    maxRounds: MAX_ROUNDS,
    players: state.players.map(p => ({
      id: p.id, name: p.name, cash: p.cash, assets: p.assets,
      netWorth: p.cash + p.assets.reduce((sum, a) => sum + a.value, 0),
      ready: Boolean(state.submissions[p.id])
    })),
    lastResults: state.lastResults,
    event: state.event,
    canStart: state.players.length === MAX_PLAYERS && state.status === "lobby"
  };
}
async function save(state) {
  await pool.query(
    `INSERT INTO game_rooms(code,status,round,state,updated_at)
     VALUES($1,$2,$3,$4,NOW())
     ON CONFLICT(code) DO UPDATE SET status=EXCLUDED.status, round=EXCLUDED.round,
       state=EXCLUDED.state, updated_at=NOW()`,
    [state.code, state.status, state.round, JSON.stringify(state)]
  );
}
async function load(code) {
  const result = await pool.query("SELECT state FROM game_rooms WHERE code=$1", [code]);
  return result.rows[0]?.state || null;
}
async function sendState(code) {
  const state = await load(code);
  if (state) io.to(code).emit("state", publicState(state));
}
function newRoom(code, player) {
  return {
    code, status: "lobby", round: 0,
    players: [{ id: player.id, name: player.name, cash: STARTING_CASH, assets: [] }],
    submissions: {}, lastResults: [], event: "Ekonomi henüz başlamadı."
  };
}
async function settleRound(state) {
  const outcomes = [];
  const events = [
    { name: "Piyasa sakin", stocks: 0.08, gold: 0.03, startup: true },
    { name: "Ekonomik büyüme", stocks: 0.18, gold: 0.07, startup: true },
    { name: "Piyasa daralması", stocks: -0.15, gold: 0.05, startup: false },
    { name: "Altın talebi arttı", stocks: -0.04, gold: 0.12, startup: true },
    { name: "Teknoloji yatırımları yükseldi", stocks: 0.10, gold: -0.02, startup: true },
    { name: "Kredi ve talep sıkışıklığı", stocks: -0.10, gold: 0.02, startup: false }
  ];
  const event = events[crypto.randomInt(events.length)];
  state.event = event.name;

  for (const player of state.players) {
    const pick = state.submissions[player.id];
    let message = "";
    if (pick === "property") {
      player.cash -= 5000;
      player.assets.push({ type: pick, name: "Konut", value: 6000 });
      player.cash += 1000;
      message = "Konut aldın: 1.000 ₺ kira ve 6.000 ₺ varlık değeri.";
    } else if (pick === "stocks") {
      player.cash -= 5000;
      const value = Math.round(5000 * (1 + event.stocks));
      player.assets.push({ type: pick, name: "Borsa portföyü", value });
      message = `Borsa portföyün ${Math.round(event.stocks * 100)}% değişti.`;
    } else if (pick === "startup") {
      player.cash -= 7000;
      const success = event.startup && crypto.randomInt(100) < 70;
      const value = success ? 10000 : 4000;
      player.assets.push({ type: pick, name: "Yeni girişim", value });
      message = success ? "Girişimin başarılı oldu." : "Girişimin beklenenden kötü performans gösterdi.";
    } else if (pick === "gold") {
      player.cash -= 4000;
      const rate = event.gold + (crypto.randomInt(11) - 5) / 100;
      const value = Math.max(0, Math.round(4000 * (1 + rate)));
      player.assets.push({ type: pick, name: "Altın", value });
      message = `Altın yatırımın ${Math.round(rate * 100)}% değişti.`;
    } else {
      const interest = Math.round(player.cash * 0.05);
      player.cash += interest;
      message = `Bankadaki paran %5 faiz kazandı: +${interest.toLocaleString("tr-TR")} ₺.`;
    }
    outcomes.push({ playerId: player.id, playerName: player.name, choice: labels[pick], message });
  }
  state.round += 1;
  state.submissions = {};
  state.lastResults = outcomes;
  state.status = state.round >= MAX_ROUNDS ? "finished" : "playing";
}
io.on("connection", socket => {
  socket.on("createRoom", async ({ name }, callback = () => {}) => {
    try {
      const player = { id: socket.id, name: safeName(name), cash: STARTING_CASH, assets: [] };
      let code;
      do { code = roomCode(); } while ((await pool.query("SELECT 1 FROM game_rooms WHERE code=$1", [code])).rowCount);
      const state = newRoom(code, player);
      await save(state);
      socket.join(code);
      callback({ ok: true, code, playerId: player.id });
      io.to(code).emit("state", publicState(state));
    } catch (e) { callback({ ok: false, error: "Oda oluşturulamadı." }); }
  });

  socket.on("joinRoom", async ({ code, name }, callback = () => {}) => {
    try {
      const normalized = String(code || "").trim().toUpperCase();
      const state = await load(normalized);
      if (!state) return callback({ ok: false, error: "Bu oda kodu bulunamadı." });
      if (state.status !== "lobby") return callback({ ok: false, error: "Oyun başlamış; yeni oyuncu katılamaz." });
      if (state.players.length >= MAX_PLAYERS) return callback({ ok: false, error: "Oda dolu." });
      const player = { id: socket.id, name: safeName(name), cash: STARTING_CASH, assets: [] };
      state.players.push(player);
      await save(state);
      socket.join(normalized);
      callback({ ok: true, code: normalized, playerId: player.id });
      io.to(normalized).emit("state", publicState(state));
    } catch (e) { callback({ ok: false, error: "Odaya katılınamadı." }); }
  });

  socket.on("startGame", async ({ code }, callback = () => {}) => {
    try {
      const state = await load(String(code || "").toUpperCase());
      if (!state) return callback({ ok: false, error: "Oda bulunamadı." });
      if (state.players.length !== MAX_PLAYERS) return callback({ ok: false, error: "Başlamak için 4 oyuncu gerekli." });
      if (state.status !== "lobby") return callback({ ok: false, error: "Oyun zaten başlamış." });
      state.status = "playing";
      state.round = 1;
      state.event = "İlk yatırım kararlarınızı verin.";
      await save(state);
      await sendState(state.code);
      callback({ ok: true });
    } catch { callback({ ok: false, error: "Oyun başlatılamadı." }); }
  });

  socket.on("submitChoice", async ({ code, playerId, choice }, callback = () => {}) => {
    try {
      const state = await load(String(code || "").toUpperCase());
      if (!state || state.status !== "playing") return callback({ ok: false, error: "Aktif oyun bulunamadı." });
      if (!choices.includes(choice)) return callback({ ok: false, error: "Geçersiz yatırım seçimi." });
      const player = state.players.find(p => p.id === playerId);
      if (!player || player.id !== socket.id) return callback({ ok: false, error: "Oyuncu doğrulanamadı." });
      if (state.submissions[playerId]) return callback({ ok: false, error: "Bu tur kararını zaten verdin." });
      const costs = { property: 5000, stocks: 5000, startup: 7000, gold: 4000, bank: 0 };
      if (player.cash < costs[choice]) return callback({ ok: false, error: "Bu yatırım için yeterli nakdin yok." });
      state.submissions[playerId] = choice;
      await save(state);
      callback({ ok: true });
      if (Object.keys(state.submissions).length === MAX_PLAYERS) {
        await settleRound(state);
        await save(state);
        io.to(state.code).emit("roundResults", { round: state.round, event: state.event, results: state.lastResults });
      }
      await sendState(state.code);
    } catch { callback({ ok: false, error: "Karar kaydedilemedi." }); }
  });

  socket.on("reconnectRoom", async ({ code, playerId }, callback = () => {}) => {
    try {
      const state = await load(String(code || "").toUpperCase());
      if (!state || !state.players.some(p => p.id === playerId)) return callback({ ok: false, error: "Oyuncu oturumu bulunamadı. Bu ilk sürümde bağlantı kimliği yenilenirse eski oyuncu oturumu geri alınamaz." });
      socket.join(state.code);
      callback({ ok: true });
      socket.emit("state", publicState(state));
    } catch { callback({ ok: false, error: "Oyun geri yüklenemedi." }); }
  });
});

server.listen(PORT, () => console.log(`Para İmparatorluğu running on ${PORT}`));
