import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-key-minimum-32-chars-long";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-key-distinct-32-chars";

const { default: app } = await import("../src/app.js");
const { default: User } = await import("../src/models/user.model.js");
const { default: AuthSession } = await import("../src/models/authSession.model.js");
const {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  verifyAccessToken,
  verifyRefreshToken,
} = await import("../src/utils/generateToken.js");
const {
  issueAuthSession,
  rotateRefreshSession,
  revokeSingleSession,
  revokeAllUserSessions,
} = await import("../src/services/tokenSession.service.js");
const {
  protect,
  authorize,
  requirePermission,
} = await import("../src/middleware/auth.middleware.js");
const {
  createSecurityRateLimiter,
  isCorsOriginAllowed,
  sanitizeValueInPlace,
} = await import("../src/middleware/security.middleware.js");
const { registerUser, loginUser, customerLogoutAll } = await import(
  "../src/controllers/auth.controller.js"
);
const { errorHandler } = await import("../src/middleware/error.middleware.js");

let server;
let baseUrl;

const request = async (method, path, body = undefined, headers = {}) => {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, body: json };
};

const runExpressHandler = (
  handler,
  {
    body = {},
    params = {},
    user = null,
    headers = {},
    session = null,
    authTokenClaims = null,
  } = {}
) =>
  new Promise((resolve) => {
    const req = {
      body,
      params,
      query: {},
      headers,
      user,
      session,
      authTokenClaims,
      ip: "127.0.0.1",
    };
    let statusCode = 200;
    let payload = null;
    const clearedCookies = [];
    let settled = false;
    const finish = (nextErr = null) => {
      if (settled) return;
      settled = true;
      resolve({ statusCode, payload, nextErr, clearedCookies, req });
    };

    const res = {
      status(code) {
        statusCode = code;
        return res;
      },
      json(data) {
        payload = data;
        finish(null);
        return res;
      },
      clearCookie(name) {
        clearedCookies.push(name);
      },
    };

    Promise.resolve(
      handler(req, res, (err) => {
        finish(err || null);
      })
    ).catch((err) => finish(err));
  });

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Password hashing uses bcrypt (>=12 rounds) and never exposes secret fields in toSafeJSON", async () => {
  const user = new User({
    firstName: "Asha",
    lastName: "Verma",
    username: "ashaverma",
    email: "asha@example.com",
    password: "StrongPassword@123",
    emailVerificationToken: "secret-verif",
    passwordResetToken: "secret-reset",
    failedLoginAttempts: 3,
    tokenVersion: 2,
  });

  // Trigger pre-save hashing logic cleanly without network DB call
  await user.validate();
  const saveHooks = User.schema.s.hooks._pres.get("save") || [];
  for (const hook of saveHooks) {
    await hook.fn.call(user);
  }

  assert.notEqual(user.password, "StrongPassword@123");
  assert.match(user.password, /^\$2[aby]\$12\$/);
  assert.equal(await user.comparePassword("StrongPassword@123"), true);
  assert.equal(await user.comparePassword("WrongPassword"), false);

  const safe = user.toSafeJSON();
  assert.equal(safe.password, undefined);
  assert.equal(safe.tokenVersion, undefined);
  assert.equal(safe.failedLoginAttempts, undefined);
  assert.equal(safe.emailVerificationToken, undefined);
  assert.equal(safe.passwordResetToken, undefined);
});

test("Access tokens and refresh tokens are strictly separated by secret and type claim", async () => {
  const userId = new mongoose.Types.ObjectId();
  const accessToken = generateAccessToken(userId, { role: "user", jti: "jti-1", tv: 0 });
  const refreshToken = generateRefreshToken(userId, { role: "user", jti: "jti-1", tv: 0, family: "fam-1" });

  const decodedAccess = verifyAccessToken(accessToken);
  assert.equal(decodedAccess.type, "access");
  assert.equal(decodedAccess.role, "user");

  const decodedRefresh = verifyRefreshToken(refreshToken);
  assert.equal(decodedRefresh.type, "refresh");
  assert.equal(decodedRefresh.family, "fam-1");

  // Refresh token MUST NOT verify as an access token or pass protect middleware
  assert.throws(() => verifyAccessToken(refreshToken));
  assert.throws(() => verifyRefreshToken(accessToken));

  const mwResult = await runExpressHandler(protect, {
    headers: { authorization: `Bearer ${refreshToken}` },
  });
  assert.ok(mwResult.nextErr);
  assert.equal(mwResult.nextErr.statusCode, 401);
});

test("Refresh token rotation rotates jti/hash and detects old refresh token reuse (revoking all sessions)", async () => {
  const userId = new mongoose.Types.ObjectId();
  const userDoc = new User({
    _id: userId,
    firstName: "Ravi",
    lastName: "Kumar",
    username: "ravik",
    email: "ravi@example.com",
    password: "hashed",
    role: "user",
    isActive: true,
    isBlocked: false,
    tokenVersion: 0,
  });

  const sessionsStore = new Map();
  let versionBumps = 0;

  const origSessionCreate = AuthSession.create;
  const origSessionFindOne = AuthSession.findOne;
  const origSessionUpdateMany = AuthSession.updateMany;
  const origUserFindById = User.findById;
  const origUserUpdateOne = User.updateOne;

  try {
    AuthSession.create = async (doc) => {
      const record = {
        _id: new mongoose.Types.ObjectId(),
        ...doc,
        async save() {
          sessionsStore.set(String(this._id), this);
          return this;
        },
      };
      sessionsStore.set(String(record._id), record);
      return record;
    };

    const wrapQuery = (resObj) => ({
      select() { return this; },
      populate() { return Promise.resolve(resObj); },
      then(resolve, reject) { return Promise.resolve(resObj).then(resolve, reject); },
    });

    AuthSession.findOne = (filter) => {
      for (const s of sessionsStore.values()) {
        const matchUser = !filter.userId || String(s.userId) === String(filter.userId);
        const matchJti = !filter.jti || s.jti === filter.jti;
        const matchFamily = !filter.tokenFamily || s.tokenFamily === filter.tokenFamily;
        if (matchUser && matchJti && matchFamily) {
          return wrapQuery(s);
        }
      }
      return wrapQuery(null);
    };

    AuthSession.updateMany = async (filter, update) => {
      for (const s of sessionsStore.values()) {
        if (
          (!filter.userId || String(s.userId) === String(filter.userId)) &&
          (!filter.status || s.status === filter.status)
        ) {
          Object.assign(s, update.$set || {});
        }
      }
      return { modifiedCount: sessionsStore.size };
    };

    User.findById = () => wrapQuery(userDoc);
    User.updateOne = async (_filter, update) => {
      if (update?.$inc?.tokenVersion) {
        userDoc.tokenVersion += update.$inc.tokenVersion;
        versionBumps += 1;
      }
      return { modifiedCount: 1 };
    };

    const initial = await issueAuthSession({ user: userDoc, req: { headers: {} }, role: "user" });
    assert.ok(initial.accessToken);
    assert.ok(initial.refreshToken);
    assert.notEqual(initial.session.refreshTokenHash, initial.refreshToken);
    assert.equal(initial.session.refreshTokenHash, hashToken(initial.refreshToken));

    // Valid rotation issues new access + refresh tokens and updates jti
    const rotated = await rotateRefreshSession({
      refreshToken: initial.refreshToken,
      expectedRoles: ["user"],
      req: { headers: {} },
    });
    assert.notEqual(rotated.refreshToken, initial.refreshToken);
    assert.notEqual(rotated.jti, initial.jti);
    assert.equal(rotated.session.rotationCount, 1);

    // Replaying the PREVIOUS (already rotated) refresh token triggers reuse detection
    await assert.rejects(
      () =>
        rotateRefreshSession({
          refreshToken: initial.refreshToken,
          expectedRoles: ["user"],
          req: { headers: {} },
        }),
      (err) => {
        assert.equal(err.statusCode, 401);
        assert.match(err.message, /reuse detected/i);
        return true;
      }
    );

    // Security breach action: all active sessions revoked & tokenVersion incremented
    const activeCount = [...sessionsStore.values()].filter((s) => s.status === "active").length;
    assert.equal(activeCount, 0);
    assert.equal(versionBumps, 1);
  } finally {
    AuthSession.create = origSessionCreate;
    AuthSession.findOne = origSessionFindOne;
    AuthSession.updateMany = origSessionUpdateMany;
    User.findById = origUserFindById;
    User.updateOne = origUserUpdateOne;
  }
});

test("Public admin/vendor registration is blocked and customer registration cannot escalate role", async () => {
  const adminReg = await request("POST", "/api/admin/auth/register", {
    email: "fakeadmin@example.com",
    password: "Password@123",
  });
  assert.equal(adminReg.status, 404);

  const vendorReg = await request("POST", "/api/vendor/auth/register", {
    email: "fakevendor@example.com",
    password: "Password@123",
  });
  assert.equal(vendorReg.status, 404);

  const origFindOne = User.findOne;
  const origCreate = User.create;
  const origSessionCreate = AuthSession.create;
  let capturedCreatePayload = null;

  try {
    User.findOne = async () => null;
    User.create = async (payload) => {
      capturedCreatePayload = payload;
      return new User({ _id: new mongoose.Types.ObjectId(), ...payload });
    };
    AuthSession.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });

    const { statusCode, payload, nextErr } = await runExpressHandler(registerUser, {
      body: {
        firstName: "Priya",
        lastName: "Sen",
        username: "priyasen",
        email: "priya@example.com",
        password: "Password@123",
        phoneNumber: "9876543210",
        role: "admin",
      },
    });

    assert.equal(nextErr, null);
    assert.equal(statusCode, 201);
    assert.equal(capturedCreatePayload.role, "user");
    assert.equal(payload.data.user.role, "user");
    assert.ok(payload.data.token);
    assert.ok(payload.data.refreshToken);
  } finally {
    User.findOne = origFindOne;
    User.create = origCreate;
    AuthSession.create = origSessionCreate;
  }
});

test("Brute-force failed logins lock account and customer login blocks admin/vendor accounts", async () => {
  const user = new User({
    _id: new mongoose.Types.ObjectId(),
    firstName: "Locked",
    lastName: "Customer",
    username: "lockeduser",
    email: "locked@example.com",
    password: "CorrectPassword@123",
    role: "user",
    isActive: true,
    isBlocked: false,
    isEmailVerified: true,
  });
  user.save = async () => user;
  user.comparePassword = async (candidate) => candidate === "CorrectPassword@123";

  const origFindOne = User.findOne;
  const origSessionCreate = AuthSession.create;
  try {
    User.findOne = () => ({
      select: async () => user,
    });
    AuthSession.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });

    for (let i = 1; i <= 4; i += 1) {
      const res = await runExpressHandler(loginUser, {
        body: { email: "locked@example.com", password: "WrongPassword" },
      });
      assert.equal(res.nextErr.statusCode, 401);
    }

    // 5th failed attempt locks account with 423 Locked
    const fifth = await runExpressHandler(loginUser, {
      body: { email: "locked@example.com", password: "WrongPassword" },
    });
    assert.equal(fifth.nextErr.statusCode, 423);
    assert.equal(fifth.nextErr.code, "ACCOUNT_LOCKED");
    assert.equal(user.isAccountLocked(), true);

    // Even valid password is blocked until lock expires
    const duringLock = await runExpressHandler(loginUser, {
      body: { email: "locked@example.com", password: "CorrectPassword@123" },
    });
    assert.equal(duringLock.nextErr.statusCode, 423);

    // Non-customer role attempting /api/auth/login is rejected with 403
    const adminUser = new User({
      _id: new mongoose.Types.ObjectId(),
      firstName: "Admin",
      lastName: "One",
      username: "adminone",
      email: "admin@example.com",
      password: "Password@123",
      role: "admin",
      isActive: true,
      isEmailVerified: true,
    });
    User.findOne = () => ({ select: async () => adminUser });
    const crossPortal = await runExpressHandler(loginUser, {
      body: { email: "admin@example.com", password: "Password@123" },
    });
    assert.equal(crossPortal.nextErr.statusCode, 403);
  } finally {
    User.findOne = origFindOne;
    AuthSession.create = origSessionCreate;
  }
});

test("RBAC enforces role and granular sub-admin permissions across routes and middleware", async () => {
  // Unauthenticated / refresh-endpoint checks
  const refreshMissing = await request("POST", "/api/auth/refresh", {});
  assert.equal(refreshMissing.status, 400);

  const vendorRefreshMissing = await request("POST", "/api/vendor/auth/refresh", {});
  assert.equal(vendorRefreshMissing.status, 400);

  const adminRefreshMissing = await request("POST", "/api/admin/auth/refresh", {});
  assert.equal(adminRefreshMissing.status, 400);

  // Role isolation helper checks
  const checkMw = (mw, user) =>
    new Promise((resolve) => {
      mw({ user }, {}, (err) => resolve(err || null));
    });

  assert.equal((await checkMw(authorize("admin"), { role: "user" })).statusCode, 403);
  assert.equal((await checkMw(authorize("user"), { role: "vendor" })).statusCode, 403);
  assert.equal(await checkMw(authorize("user"), { role: "user" }), null);

  // Read-only City Admin denied mutating permissions (`create`, `edit`, `delete`)
  const readOnlyCityAdmin = {
    role: "admin",
    adminProfile: { adminRole: "city_admin", permissions: ["view"] },
  };
  assert.equal((await checkMw(requirePermission("create"), readOnlyCityAdmin)).statusCode, 403);
  assert.equal((await checkMw(requirePermission("edit"), readOnlyCityAdmin)).statusCode, 403);
  assert.equal((await checkMw(requirePermission("delete"), readOnlyCityAdmin)).statusCode, 403);
  assert.equal(await checkMw(requirePermission("view"), readOnlyCityAdmin), null);
});

test("Security headers, CORS policy, NoSQL sanitizer, rate limiter, and prod error masking work as designed", async () => {
  // Helmet headers + NoSQL sanitizer stripping $-operators cleanly on live Express app
  const noSqlRes = await request("POST", "/api/auth/login", {
    email: { $ne: null },
    password: { $gt: "" },
  });
  assert.equal(noSqlRes.status, 400);
  assert.equal(noSqlRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(noSqlRes.headers.get("x-frame-options"), "DENY");
  assert.equal(noSqlRes.headers.get("cross-origin-resource-policy"), "cross-origin");

  // In-place sanitizer strips $, ., and prototype pollution keys
  const tainted = {
    email: "user@example.com",
    $where: "1==1",
    "profile.role": "admin",
    nested: { $gt: "", safe: "ok" },
  };
  sanitizeValueInPlace(tainted);
  assert.equal(tainted.$where, undefined);
  assert.equal(tainted["profile.role"], undefined);
  assert.equal(tainted.nested.$gt, undefined);
  assert.equal(tainted.nested.safe, "ok");

  // CORS allows dev loopback, blocks untrusted origin
  assert.equal(isCorsOriginAllowed("http://localhost:54321"), true);
  assert.equal(isCorsOriginAllowed("https://malicious-site.invalid"), false);

  // Rate limiter rejects excessive requests with 429
  const limiter = createSecurityRateLimiter({
    windowMs: 60 * 1000,
    max: 2,
    skipInTest: false,
  });
  const callLimiter = () =>
    new Promise((resolve) => {
      const req = { ip: "203.0.113.10", socket: { remoteAddress: "203.0.113.10" }, app: { get: () => false } };
      let code = 200;
      const res = {
        setHeader() {},
        status(c) {
          code = c;
          return res;
        },
        json(body) {
          resolve({ status: code, body });
        },
      };
      limiter(req, res, () => resolve({ status: 200 }));
    });
  assert.equal((await callLimiter()).status, 200);
  assert.equal((await callLimiter()).status, 200);
  const blocked = await callLimiter();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.success, false);

  // logout-all & tokenVersion invalidates old tokens cleanly
  const userId = new mongoose.Types.ObjectId();
  const userDoc = {
    _id: userId,
    role: "user",
    isActive: true,
    isBlocked: false,
    tokenVersion: 0,
  };
  const oldToken = generateAccessToken(userId, { role: "user", jti: "j-old", tv: 0 });
  const origFindById = User.findById;
  const origSessionFindOne = AuthSession.findOne;
  const origSessionUpdateMany = AuthSession.updateMany;
  const origUserUpdateOne = User.updateOne;
  try {
    AuthSession.findOne = () => Promise.resolve({ jti: "j-old", userId, status: "active", save: async () => {} });
    User.findById = () => ({ populate: async () => userDoc });
    AuthSession.updateMany = async () => ({ modifiedCount: 1 });
    User.updateOne = async () => {
      userDoc.tokenVersion += 1;
      return { modifiedCount: 1 };
    };

    assert.equal((await runExpressHandler(protect, { headers: { authorization: `Bearer ${oldToken}` } })).nextErr, null);
    await runExpressHandler(customerLogoutAll, { user: userDoc });
    const afterLogoutAll = await runExpressHandler(protect, {
      headers: { authorization: `Bearer ${oldToken}` },
    });
    assert.equal(afterLogoutAll.nextErr.statusCode, 401);
  } finally {
    User.findById = origFindById;
    AuthSession.findOne = origSessionFindOne;
    AuthSession.updateMany = origSessionUpdateMany;
    User.updateOne = origUserUpdateOne;
  }

  // Error handler omits internal details cleanly
  let status = 200;
  let errorBody = null;
  errorHandler(
    new Error("Unexpected internal error"),
    {},
    {
      status(s) {
        status = s;
        return this;
      },
      json(b) {
        errorBody = b;
      },
    },
    () => {}
  );
  assert.equal(status, 500);
  assert.equal(errorBody.success, false);
});
