const path = require("path");
const fs = require("fs-extra");
const mime = require("mime-types");
const { Api, TelegramClient } = require("telegram");
const { StringSession } = require("telegram/sessions");
const { NewMessage } = require("telegram/events");
const { readAccounts, removeAccount, safeId, upsertAccount } = require("./store");

const apiId = Number(process.env.TELEGRAM_API_ID || 0);
const apiHash = process.env.TELEGRAM_API_HASH || "";
const downloadDir = process.env.DOWNLOAD_DIR || path.join(process.env.DATA_DIR || "/data", "downloads");

const clients = new Map();
const peerCache = new Map();
const pendingLogins = new Map();

function assertTelegramConfig() {
  if (!apiId || !apiHash || apiHash.includes("put-your")) {
    const err = new Error("请先在 .env 填写 TELEGRAM_API_ID 和 TELEGRAM_API_HASH");
    err.status = 500;
    throw err;
  }
}

function toText(value) {
  if (value === undefined || value === null) return "";
  return typeof value === "bigint" ? value.toString() : String(value);
}

function peerKey(entity) {
  const klass = entity.className || entity.constructor?.name || "Peer";
  return `${klass}:${toText(entity.id)}`;
}

function serializeEntity(entity) {
  const title = entity.title || [entity.firstName, entity.lastName].filter(Boolean).join(" ") || entity.username || "Unknown";
  return {
    id: peerKey(entity),
    rawId: toText(entity.id),
    title,
    username: entity.username || "",
    type: entity.broadcast ? "channel" : entity.megagroup || entity.gigagroup ? "group" : entity.className === "User" ? "private" : "chat"
  };
}

function serializeMessage(message) {
  const media = message.media ? {
    className: message.media.className || message.media.constructor?.name || "Media",
    hasPreview: Boolean(message.photo || message.document),
    mimeType: message.document?.mimeType || "",
    fileName: message.file?.name || message.document?.attributes?.find?.((a) => a.fileName)?.fileName || "",
    size: toText(message.file?.size || message.document?.size || "")
  } : null;

  return {
    id: message.id,
    date: message.date ? new Date(message.date * 1000).toISOString() : "",
    text: message.message || "",
    outgoing: Boolean(message.out),
    senderId: toText(message.senderId),
    media
  };
}

async function createClient(sessionString = "") {
  assertTelegramConfig();
  const client = new TelegramClient(new StringSession(sessionString), apiId, apiHash, {
    connectionRetries: 5
  });
  await client.connect();
  return client;
}

async function loadSavedClients(io) {
  const accounts = await readAccounts();
  for (const account of accounts) {
    try {
      const client = await createClient(account.session);
      if (await client.checkAuthorization()) {
        clients.set(account.id, client);
        registerUpdates(io, account.id, client);
      }
    } catch (error) {
      console.warn(`Failed to connect account ${account.label}:`, error.message);
    }
  }
}

function registerUpdates(io, accountId, client) {
  if (client.__feigrameUpdatesRegistered) return;
  client.__feigrameUpdatesRegistered = true;
  client.addEventHandler((event) => {
    const message = event.message;
    if (!message) return;
    io.to(`account:${accountId}`).emit("message:new", {
      accountId,
      message: serializeMessage(message),
      peerId: message.chatId ? toText(message.chatId) : ""
    });
  }, new NewMessage({}));
}

async function listAccounts() {
  const accounts = await readAccounts();
  return accounts.map(({ session, ...safe }) => ({
    ...safe,
    connected: clients.has(safe.id)
  }));
}

async function getClient(accountId) {
  const existing = clients.get(accountId);
  if (existing) return existing;
  const account = (await readAccounts()).find((item) => item.id === accountId);
  if (!account) throw Object.assign(new Error("账号不存在"), { status: 404 });
  const client = await createClient(account.session);
  if (!(await client.checkAuthorization())) throw Object.assign(new Error("账号登录已失效"), { status: 401 });
  clients.set(accountId, client);
  return client;
}

async function startLogin({ label, phoneNumber }) {
  const client = await createClient("");
  const sent = await client.sendCode({ apiId, apiHash }, phoneNumber);
  const loginId = safeId("login");
  pendingLogins.set(loginId, {
    client,
    label: label || phoneNumber,
    phoneNumber,
    phoneCodeHash: sent.phoneCodeHash
  });
  return { loginId, isCodeViaApp: sent.isCodeViaApp };
}

async function completeCode({ loginId, code }, io) {
  const pending = pendingLogins.get(loginId);
  if (!pending) throw Object.assign(new Error("登录流程已过期，请重新发送验证码"), { status: 400 });
  try {
    await pending.client.invoke(new Api.auth.SignIn({
      phoneNumber: pending.phoneNumber,
      phoneCodeHash: pending.phoneCodeHash,
      phoneCode: code
    }));
  } catch (error) {
    if (error.message && error.message.includes("SESSION_PASSWORD_NEEDED")) {
      return { passwordRequired: true };
    }
    throw error;
  }
  return saveLoggedInClient(loginId, io);
}

async function completePassword({ loginId, password }, io) {
  const pending = pendingLogins.get(loginId);
  if (!pending) throw Object.assign(new Error("登录流程已过期，请重新开始"), { status: 400 });
  await pending.client.signInWithPassword({ apiId, apiHash }, {
    password: async () => password,
    onError: (error) => {
      throw error;
    }
  });
  return saveLoggedInClient(loginId, io);
}

async function saveLoggedInClient(loginId, io) {
  const pending = pendingLogins.get(loginId);
  const me = await pending.client.getMe();
  const id = safeId("account");
  const account = {
    id,
    label: pending.label,
    phoneNumber: pending.phoneNumber,
    displayName: [me.firstName, me.lastName].filter(Boolean).join(" ") || me.username || pending.label,
    username: me.username || "",
    session: pending.client.session.save(),
    createdAt: new Date().toISOString()
  };
  await upsertAccount(account);
  clients.set(id, pending.client);
  registerUpdates(io, id, pending.client);
  pendingLogins.delete(loginId);
  return { account: { ...account, session: undefined, connected: true } };
}

async function logout(accountId) {
  const client = clients.get(accountId);
  if (client) {
    try {
      await client.disconnect();
    } catch {}
  }
  clients.delete(accountId);
  peerCache.delete(accountId);
  await removeAccount(accountId);
}

async function listChats(accountId, query = "") {
  const client = await getClient(accountId);
  const dialogs = await client.getDialogs({ limit: 80 });
  const accountPeers = new Map();
  const normalizedQuery = query.trim().toLowerCase();
  const items = dialogs
    .map((dialog) => {
      const entity = dialog.entity;
      const chat = serializeEntity(entity);
      accountPeers.set(chat.id, entity);
      return {
        ...chat,
        unreadCount: dialog.unreadCount || 0,
        pinned: Boolean(dialog.pinned),
        archived: Boolean(dialog.archived),
        lastMessage: dialog.message ? serializeMessage(dialog.message) : null
      };
    })
    .filter((chat) => !normalizedQuery || chat.title.toLowerCase().includes(normalizedQuery) || chat.username.toLowerCase().includes(normalizedQuery));
  peerCache.set(accountId, accountPeers);
  return items;
}

async function resolvePeer(accountId, peerId) {
  if (!peerCache.has(accountId)) await listChats(accountId);
  const entity = peerCache.get(accountId)?.get(peerId);
  if (!entity) throw Object.assign(new Error("找不到会话，请刷新会话列表"), { status: 404 });
  return entity;
}

async function listMessages(accountId, peerId, limit = 50) {
  const client = await getClient(accountId);
  const entity = await resolvePeer(accountId, peerId);
  const messages = await client.getMessages(entity, { limit: Number(limit) || 50 });
  return messages.map(serializeMessage).reverse();
}

async function sendText(accountId, peerId, text) {
  const client = await getClient(accountId);
  const entity = await resolvePeer(accountId, peerId);
  const message = await client.sendMessage(entity, { message: text });
  return serializeMessage(message);
}

async function search(accountId, query) {
  const client = await getClient(accountId);
  const dialogs = await listChats(accountId, query);
  const global = query
    ? await client.getMessages(undefined, { search: query, limit: 30 }).catch(() => [])
    : [];
  return {
    chats: dialogs,
    messages: global.map(serializeMessage)
  };
}

async function downloadMedia(accountId, peerId, messageId) {
  const client = await getClient(accountId);
  const entity = await resolvePeer(accountId, peerId);
  const [message] = await client.getMessages(entity, { ids: [Number(messageId)] });
  if (!message || !message.media) throw Object.assign(new Error("这条消息没有可下载媒体"), { status: 404 });
  await fs.ensureDir(downloadDir);
  const buffer = await client.downloadMedia(message, {});
  const guessedName = message.file?.name || `telegram-${accountId}-${messageId}`;
  const filePath = path.join(downloadDir, guessedName);
  await fs.writeFile(filePath, buffer);
  return {
    filePath,
    fileName: guessedName,
    contentType: mime.getType(filePath) || "application/octet-stream"
  };
}

module.exports = {
  completeCode,
  completePassword,
  downloadMedia,
  listAccounts,
  listChats,
  listMessages,
  loadSavedClients,
  logout,
  search,
  sendText,
  startLogin
};
