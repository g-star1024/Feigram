require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const { createServer } = require("http");
const { Server } = require("socket.io");
const { authMiddleware, login, verifyToken } = require("./auth");
const { ensureStore } = require("./store");
const tg = require("./telegramService");

const port = Number(process.env.APP_PORT || 3088);
const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true }
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "1mb" }));

function asyncRoute(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.post("/api/login", asyncRoute(login));

app.use("/api", authMiddleware());

app.get("/api/accounts", asyncRoute(async (_req, res) => {
  res.json(await tg.listAccounts());
}));

app.delete("/api/accounts/:id", asyncRoute(async (req, res) => {
  await tg.logout(req.params.id);
  res.json({ ok: true });
}));

app.get("/api/chats", asyncRoute(async (req, res) => {
  res.json(await tg.listChats(req.query.account, req.query.query || ""));
}));

app.get("/api/messages", asyncRoute(async (req, res) => {
  res.json(await tg.listMessages(req.query.account, req.query.peer, req.query.limit));
}));

app.post("/api/messages", asyncRoute(async (req, res) => {
  const { account, peer, text } = req.body || {};
  if (!text || !text.trim()) {
    res.status(400).json({ error: "消息不能为空" });
    return;
  }
  res.json(await tg.sendText(account, peer, text.trim()));
}));

app.get("/api/search", asyncRoute(async (req, res) => {
  res.json(await tg.search(req.query.account, req.query.query || ""));
}));

app.get("/api/media/:account/:peer/:messageId", asyncRoute(async (req, res) => {
  const media = await tg.downloadMedia(req.params.account, req.params.peer, req.params.messageId);
  res.download(media.filePath, media.fileName);
}));

app.use(express.static(path.join(__dirname, "..", "public")));
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token || "";
  if (await verifyToken(token)) next();
  else next(new Error("未授权"));
});

io.on("connection", (socket) => {
  socket.on("account:join", (accountId) => {
    if (accountId) socket.join(`account:${accountId}`);
  });

  socket.on("login:start", async (payload, reply) => {
    try {
      reply({ ok: true, data: await tg.startLogin(payload || {}) });
    } catch (error) {
      reply({ ok: false, error: error.message });
    }
  });

  socket.on("login:code", async (payload, reply) => {
    try {
      reply({ ok: true, data: await tg.completeCode(payload || {}, io) });
    } catch (error) {
      reply({ ok: false, error: error.message });
    }
  });

  socket.on("login:password", async (payload, reply) => {
    try {
      reply({ ok: true, data: await tg.completePassword(payload || {}, io) });
    } catch (error) {
      reply({ ok: false, error: error.message });
    }
  });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ error: error.message || "服务器错误" });
});

ensureStore()
  .then(() => tg.loadSavedClients(io))
  .then(() => {
    server.listen(port, "0.0.0.0", () => {
      console.log(`Feigrame is listening on http://0.0.0.0:${port}`);
    });
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
