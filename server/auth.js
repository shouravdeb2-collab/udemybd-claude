import jwt from "jsonwebtoken";
import { isCurrentSession } from "./sessions.js";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not set. Add it to .env.");
}

export function signToken(user, sessionId) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email, sid: sessionId },
    JWT_SECRET,
    { expiresIn: "12h" }
  );
}

// Given only to the extension's background script, so it can ask whether
// the login it opened tools for is still the current one.
export function signExtensionToken(userId, sessionId) {
  return jwt.sign({ sub: userId, sid: sessionId, typ: "extension" }, JWT_SECRET, { expiresIn: "30d" });
}

export async function isExtensionTokenCurrent(token) {
  let claims;
  try {
    claims = jwt.verify(token, JWT_SECRET);
  } catch {
    return false;
  }
  return claims.typ === "extension" && (await isCurrentSession(claims.sub, claims.sid));
}

// Returns { user } for a valid login cookie, otherwise { status, error }.
export async function readLogin(token) {
  if (!token) return { status: 401, error: "Not authenticated" };
  let user;
  try {
    user = jwt.verify(token, JWT_SECRET);
    if (user.typ) throw new Error("Not a login token");
    // Logins from before single-login support carry no session id.
    if (user.role !== "admin" && !user.sid) throw new Error("No session id");
  } catch {
    return { status: 401, error: "Session expired, please log in again" };
  }
  try {
    if (user.role !== "admin" && !(await isCurrentSession(user.sub, user.sid))) {
      return { status: 401, error: "You were signed out because your account signed in on another browser." };
    }
  } catch (err) {
    console.error("Session check failed:", err);
    return { status: 503, error: "Could not check your session, please try again" };
  }
  return { user };
}

export async function requireAuth(req, res, next) {
  const { user, status, error } = await readLogin(req.cookies?.session);
  if (!user) return res.status(status).json({ error });
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ error: "Admin only" });
  }
  next();
}
