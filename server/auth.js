import jwt from "jsonwebtoken";
import { prisma } from "./db.js";

const secret = () => process.env.JWT_SECRET ?? "";

export function signToken(user) {
  if (secret().length < 32)
    throw new Error("JWT_SECRET must contain at least 32 characters");
  return jwt.sign(user, secret(), { expiresIn: "12h" });
}

export async function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Sign in to continue." });
  try {
    const payload = jwt.verify(token, secret());
    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      select: { id: true, name: true, email: true, role: true, active: true },
    });
    if (!user?.active)
      return res.status(401).json({ error: "This account is inactive." });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Your session is invalid or expired." });
  }
}

export function allow(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role))
      return res
        .status(403)
        .json({ error: "You do not have permission to do that." });
    next();
  };
}
