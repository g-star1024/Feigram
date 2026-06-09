const crypto = require("crypto");
const { getSecret } = require("./store");

function requiredPassword() {
  return process.env.APP_PASSWORD || "";
}

async function makeToken(password) {
  const secret = await getSecret();
  return crypto.createHmac("sha256", secret).update(password).digest("hex");
}

async function verifyToken(token) {
  if (!requiredPassword()) return true;
  if (!token) return false;
  const expected = await makeToken(requiredPassword());
  const actual = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  if (actual.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(actual, expectedBuffer);
}

async function login(req, res) {
  const { password } = req.body || {};
  if (!requiredPassword()) {
    res.json({ token: await makeToken("open") });
    return;
  }
  if (password !== requiredPassword()) {
    res.status(401).json({ error: "APP_PASSWORD 不正确" });
    return;
  }
  res.json({ token: await makeToken(password) });
}

function authMiddleware() {
  return async (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : req.query.token || "";
    if (await verifyToken(token)) {
      next();
      return;
    }
    res.status(401).json({ error: "请先输入应用访问密码" });
  };
}

module.exports = { authMiddleware, login, makeToken, verifyToken };
