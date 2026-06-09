import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import {
  Archive,
  Bell,
  Download,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Sun,
  UserRound,
  X
} from "lucide-react";
import { api, appLogin, getToken } from "./api";
import "./styles/app.css";

function cx(...items) {
  return items.filter(Boolean).join(" ");
}

function formatTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function useSocket(token) {
  return useMemo(() => {
    if (!token) return null;
    return io("/", { auth: { token } });
  }, [token]);
}

function LoginGate({ onReady }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const token = await appLogin(password);
      onReady(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <form className="auth-panel" onSubmit={submit}>
        <div className="brand-row">
          <div className="brand-mark"><MessageSquare size={24} /></div>
          <div>
            <h1>Feigrame</h1>
            <p>fnOS Telegram Web Client</p>
          </div>
        </div>
        <label>
          <span>应用访问密码</span>
          <input
            autoFocus
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="APP_PASSWORD"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          <Shield size={18} />
          {busy ? "验证中" : "进入"}
        </button>
      </form>
    </main>
  );
}

function AccountLogin({ socket, onDone }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState("phone");
  const [label, setLabel] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [loginId, setLoginId] = useState("");
  const [error, setError] = useState("");

  function call(event, payload) {
    return new Promise((resolve, reject) => {
      socket.emit(event, payload, (reply) => {
        if (reply?.ok) resolve(reply.data);
        else reject(new Error(reply?.error || "操作失败"));
      });
    });
  }

  async function start(event) {
    event.preventDefault();
    setError("");
    try {
      const data = await call("login:start", { label, phoneNumber });
      setLoginId(data.loginId);
      setStep("code");
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitCode(event) {
    event.preventDefault();
    setError("");
    try {
      const data = await call("login:code", { loginId, code });
      if (data.passwordRequired) setStep("password");
      else {
        setOpen(false);
        onDone(data.account);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitPassword(event) {
    event.preventDefault();
    setError("");
    try {
      const data = await call("login:password", { loginId, password });
      setOpen(false);
      onDone(data.account);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!open) {
    return (
      <button className="icon-button labeled" onClick={() => setOpen(true)} title="添加账号">
        <Plus size={18} />
        添加账号
      </button>
    );
  }

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <button className="close" onClick={() => setOpen(false)} title="关闭"><X size={18} /></button>
        <h2>登录 Telegram</h2>
        {step === "phone" && (
          <form onSubmit={start} className="stack">
            <label><span>账号名称</span><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="我的 Telegram" /></label>
            <label><span>手机号</span><input value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} placeholder="+86..." required /></label>
            <button className="primary"><Send size={18} />发送验证码</button>
          </form>
        )}
        {step === "code" && (
          <form onSubmit={submitCode} className="stack">
            <label><span>验证码</span><input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Telegram 收到的验证码" required /></label>
            <button className="primary"><Send size={18} />完成登录</button>
          </form>
        )}
        {step === "password" && (
          <form onSubmit={submitPassword} className="stack">
            <label><span>两步验证密码</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
            <button className="primary"><Shield size={18} />验证密码</button>
          </form>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function App() {
  const [token, setTokenState] = useState(getToken());
  const [theme, setTheme] = useState(localStorage.getItem("feigrame.theme") || "dark");
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState("");
  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notifications, setNotifications] = useState("Notification" in window && Notification.permission === "granted");
  const socket = useSocket(token);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("feigrame.theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!token) return;
    refreshAccounts();
  }, [token]);

  useEffect(() => {
    if (!accountId) return;
    socket?.emit("account:join", accountId);
    loadChats();
  }, [accountId, socket]);

  useEffect(() => {
    if (!socket) return;
    const handler = ({ accountId: incomingAccount, message }) => {
      if (incomingAccount !== accountId) return;
      if (notifications && !message.outgoing && message.text) {
        new Notification("Telegram 新消息", { body: message.text.slice(0, 120) });
      }
      setMessages((current) => [...current, message]);
    };
    socket.on("message:new", handler);
    return () => socket.off("message:new", handler);
  }, [socket, accountId, notifications]);

  async function refreshAccounts() {
    setError("");
    const list = await api("/api/accounts").catch((err) => {
      setError(err.message);
      return [];
    });
    setAccounts(list);
    if (!accountId && list[0]) setAccountId(list[0].id);
  }

  async function loadChats(nextQuery = query) {
    if (!accountId) return;
    setBusy(true);
    setError("");
    try {
      const list = await api(`/api/chats?account=${encodeURIComponent(accountId)}&query=${encodeURIComponent(nextQuery)}`);
      setChats(list);
      if (!activeChat && list[0]) selectChat(list[0]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function selectChat(chat) {
    setActiveChat(chat);
    setBusy(true);
    try {
      setMessages(await api(`/api/messages?account=${encodeURIComponent(accountId)}&peer=${encodeURIComponent(chat.id)}&limit=60`));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!draft.trim() || !activeChat) return;
    const text = draft.trim();
    setDraft("");
    try {
      const sent = await api("/api/messages", {
        method: "POST",
        body: JSON.stringify({ account: accountId, peer: activeChat.id, text })
      });
      setMessages((current) => [...current, sent]);
    } catch (err) {
      setError(err.message);
      setDraft(text);
    }
  }

  async function enableNotifications() {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    setNotifications(permission === "granted");
  }

  if (!token) return <LoginGate onReady={setTokenState} />;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="topbar">
          <div className="brand-compact"><MessageSquare size={20} /> Feigrame</div>
          <div className="tools">
            <button className="icon-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="切换主题">
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className="icon-button" onClick={enableNotifications} title="通知提醒"><Bell size={18} /></button>
          </div>
        </div>

        <div className="account-row">
          <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>{account.displayName || account.label}</option>
            ))}
          </select>
          {socket && <AccountLogin socket={socket} onDone={() => refreshAccounts()} />}
        </div>

        <form className="search" onSubmit={(event) => { event.preventDefault(); loadChats(query); }}>
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索私聊、群组、频道" />
          <button title="搜索"><RefreshCw size={16} /></button>
        </form>

        <div className="chat-list">
          {chats.map((chat) => (
            <button key={chat.id} className={cx("chat-item", activeChat?.id === chat.id && "active")} onClick={() => selectChat(chat)}>
              <span className="avatar"><UserRound size={18} /></span>
              <span className="chat-copy">
                <strong>{chat.title}</strong>
                <small>{chat.lastMessage?.text || chat.type}</small>
              </span>
              {chat.unreadCount > 0 && <span className="badge">{chat.unreadCount}</span>}
            </button>
          ))}
          {!chats.length && <div className="empty">暂无会话</div>}
        </div>
      </aside>

      <section className="conversation">
        {activeChat ? (
          <>
            <header className="conversation-head">
              <div>
                <h2>{activeChat.title}</h2>
                <p>{activeChat.type} {activeChat.username ? `@${activeChat.username}` : ""}</p>
              </div>
              <button className="icon-button" title="归档占位"><Archive size={18} /></button>
            </header>
            {error && <p className="error inline">{error}</p>}
            <div className="messages">
              {messages.map((message) => (
                <article key={`${message.id}-${message.date}`} className={cx("bubble", message.outgoing && "mine")}>
                  {message.text && <p>{message.text}</p>}
                  {message.media && (
                    <a className="media-chip" href={`/api/media/${accountId}/${encodeURIComponent(activeChat.id)}/${message.id}?token=${encodeURIComponent(getToken())}`} target="_blank" rel="noreferrer">
                      <Download size={15} />
                      {message.media.fileName || message.media.mimeType || "下载媒体"}
                    </a>
                  )}
                  <time>{formatTime(message.date)}</time>
                </article>
              ))}
              {busy && <div className="empty">加载中</div>}
            </div>
            <form className="composer" onSubmit={sendMessage}>
              <textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="输入消息" rows={1} />
              <button className="primary" title="发送"><Send size={18} /></button>
            </form>
          </>
        ) : (
          <div className="blank-state">
            <MessageSquare size={40} />
            <h2>选择或添加一个 Telegram 账号</h2>
          </div>
        )}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
