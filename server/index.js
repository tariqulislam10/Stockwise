import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "./db.js";
import { allow, authenticate, signToken } from "./auth.js";
import { productInput, saleInput, stockMovementInput } from "./validation.js";
import { createSale, recordMovement } from "./services/inventory.js";

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") ?? true }));
app.use(express.json({ limit: "1mb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60_000, limit: 30 }));
const adminVendor = allow("ADMIN", "VENDOR");
const admin = allow("ADMIN");
const required = (schema, body) => schema.parse(body);
const asyncRoute = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.post(
  "/api/auth/register",
  asyncRoute(async (req, res) => {
    const data = required(
      z.object({
        name: z.string().trim().min(2).max(80),
        email: z.string().email(),
        password: z.string().min(10).max(100),
      }),
      req.body,
    );
    const exists = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
    });
    if (exists)
      return res
        .status(409)
        .json({ error: "An account with this email already exists." });
    const user = await prisma.user.create({
      data: {
        ...data,
        email: data.email.toLowerCase(),
        passwordHash: await bcrypt.hash(data.password, 12),
        role: "USER",
      },
      select: { id: true, name: true, email: true, role: true },
    });
    res.status(201).json({ user, token: signToken(user) });
  }),
);
app.post(
  "/api/auth/login",
  asyncRoute(async (req, res) => {
    const data = required(
      z.object({ email: z.string().email(), password: z.string().min(1) }),
      req.body,
    );
    const user = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
    });
    if (
      !user?.active ||
      !(await bcrypt.compare(data.password, user.passwordHash))
    )
      return res.status(401).json({ error: "Email or password is incorrect." });
    const safe = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
    res.json({ user: safe, token: signToken(safe) });
  }),
);
app.use("/api", authenticate);
app.get("/api/me", (req, res) => res.json(req.user));

app.get(
  "/api/dashboard",
  asyncRoute(async (req, res) => {
    const where = req.user.role === "VENDOR" ? { vendorId: req.user.id } : {};
    const monthStart = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      1,
    );
    const [products, sales, movement, recentSales] = await Promise.all([
      prisma.product.findMany({
        where,
        select: {
          id: true,
          name: true,
          quantity: true,
          price: true,
          reorderLevel: true,
        },
      }),
      prisma.sale.findMany({
        where: {
          ...(req.user.role === "VENDOR"
            ? { items: { some: { product: { vendorId: req.user.id } } } }
            : {}),
          createdAt: { gte: monthStart },
        },
        select: { total: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      prisma.stockMovement.count({
        where:
          req.user.role === "VENDOR"
            ? { product: { vendorId: req.user.id } }
            : {},
      }),
      prisma.sale.findMany({
        where:
          req.user.role === "VENDOR"
            ? { items: { some: { product: { vendorId: req.user.id } } } }
            : {},
        include: { customer: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);
    const lowStock = products.filter(
      (p) => p.quantity <= p.reorderLevel,
    ).length;
    res.json({
      metrics: {
        inventoryValue: products.reduce(
          (n, p) => n + Number(p.price) * p.quantity,
          0,
        ),
        productCount: products.length,
        salesTotal: sales.reduce((n, s) => n + Number(s.total), 0),
        lowStock,
        movement,
      },
      recentSales,
      chart: sales
        .slice(0, 30)
        .reverse()
        .map((s) => ({
          date: s.createdAt.toISOString().slice(0, 10),
          amount: Number(s.total),
        })),
    });
  }),
);

app.get(
  "/api/products",
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "");
    const where = {
      ...(req.user.role === "VENDOR" ? { vendorId: req.user.id } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { sku: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    res.json(
      await prisma.product.findMany({
        where,
        include: {
          category: true,
          vendor: { select: { id: true, name: true } },
        },
        orderBy: { updatedAt: "desc" },
      }),
    );
  }),
);
app.post(
  "/api/products",
  adminVendor,
  asyncRoute(async (req, res) => {
    const data = required(productInput, req.body);
    const vendorId =
      req.user.role === "VENDOR"
        ? req.user.id
        : z.string().parse(req.body.vendorId ?? req.user.id);
    res
      .status(201)
      .json(await prisma.product.create({ data: { ...data, vendorId } }));
  }),
);
app.patch(
  "/api/products/:id",
  adminVendor,
  asyncRoute(async (req, res) => {
    const current = await prisma.product.findUnique({
      where: { id: req.params.id },
    });
    if (
      !current ||
      (req.user.role === "VENDOR" && current.vendorId !== req.user.id)
    )
      return res.status(404).json({ error: "Product not found." });
    const data = required(productInput.partial(), req.body);
    if (data.quantity !== undefined)
      return res
        .status(400)
        .json({ error: "Use the stock movement endpoint to change quantity." });
    res.json(await prisma.product.update({ where: { id: current.id }, data }));
  }),
);
app.delete(
  "/api/products/:id",
  admin,
  asyncRoute(async (req, res) => {
    await prisma.product.delete({ where: { id: req.params.id } });
    res.status(204).end();
  }),
);

app.get(
  "/api/categories",
  asyncRoute(async (_req, res) =>
    res.json(
      await prisma.category.findMany({
        include: { _count: { select: { products: true } } },
        orderBy: { name: "asc" },
      }),
    ),
  ),
);
app.post(
  "/api/categories",
  adminVendor,
  asyncRoute(async (req, res) => {
    const d = required(
      z.object({
        name: z.string().trim().min(2).max(80),
        description: z.string().max(500).optional(),
      }),
      req.body,
    );
    res.status(201).json(await prisma.category.create({ data: d }));
  }),
);
app.patch(
  "/api/categories/:id",
  adminVendor,
  asyncRoute(async (req, res) => {
    const d = required(
      z.object({
        name: z.string().trim().min(2).max(80).optional(),
        description: z.string().max(500).nullable().optional(),
      }),
      req.body,
    );
    res.json(
      await prisma.category.update({ where: { id: req.params.id }, data: d }),
    );
  }),
);
app.delete(
  "/api/categories/:id",
  admin,
  asyncRoute(async (req, res) => {
    await prisma.category.delete({ where: { id: req.params.id } });
    res.status(204).end();
  }),
);

app.get(
  "/api/customers",
  adminVendor,
  asyncRoute(async (_req, res) =>
    res.json(
      await prisma.customer.findMany({
        include: { _count: { select: { sales: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ),
  ),
);
app.post(
  "/api/customers",
  adminVendor,
  asyncRoute(async (req, res) => {
    const d = required(
      z.object({
        name: z.string().trim().min(2).max(100),
        email: z.string().email().optional().or(z.literal("")),
        phone: z.string().max(30).optional(),
      }),
      req.body,
    );
    res
      .status(201)
      .json(
        await prisma.customer.create({
          data: { ...d, email: d.email || null },
        }),
      );
  }),
);
app.patch(
  "/api/customers/:id",
  adminVendor,
  asyncRoute(async (req, res) => {
    const d = required(
      z.object({
        name: z.string().trim().min(2).max(100).optional(),
        email: z.string().email().nullable().optional(),
        phone: z.string().max(30).nullable().optional(),
      }),
      req.body,
    );
    res.json(
      await prisma.customer.update({ where: { id: req.params.id }, data: d }),
    );
  }),
);
app.delete(
  "/api/customers/:id",
  admin,
  asyncRoute(async (req, res) => {
    await prisma.customer.delete({ where: { id: req.params.id } });
    res.status(204).end();
  }),
);

app.get(
  "/api/stock",
  adminVendor,
  asyncRoute(async (req, res) =>
    res.json(
      await prisma.stockMovement.findMany({
        where:
          req.user.role === "VENDOR"
            ? { product: { vendorId: req.user.id } }
            : {},
        include: {
          product: { select: { name: true, sku: true } },
          user: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ),
  ),
);
app.post(
  "/api/stock",
  adminVendor,
  asyncRoute(async (req, res) => {
    const data = required(stockMovementInput, req.body);
    res.status(201).json(await recordMovement(data, req.user));
  }),
);

app.get(
  "/api/sales",
  adminVendor,
  asyncRoute(async (req, res) =>
    res.json(
      await prisma.sale.findMany({
        where:
          req.user.role === "VENDOR"
            ? { items: { some: { product: { vendorId: req.user.id } } } }
            : {},
        include: {
          customer: true,
          items: { include: { product: true } },
          payments: true,
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
    ),
  ),
);
app.post(
  "/api/sales",
  adminVendor,
  asyncRoute(async (req, res) => {
    const data = required(saleInput, req.body);
    res.status(201).json(await createSale(data, req.user));
  }),
);

app.get(
  "/api/payments",
  adminVendor,
  asyncRoute(async (req, res) => {
    const payments = await prisma.payment.findMany({
      where:
        req.user.role === "VENDOR"
          ? {
              sale: { items: { some: { product: { vendorId: req.user.id } } } },
            }
          : {},
      include: {
        sale: {
          select: {
            reference: true,
            total: true,
            customer: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(payments);
  }),
);
app.post(
  "/api/payments",
  adminVendor,
  asyncRoute(async (req, res) => {
    const d = required(
      z.object({
        saleId: z.string(),
        amount: z.coerce.number().positive(),
        method: z.string().trim().min(2).max(40),
        reference: z.string().max(100).optional(),
      }),
      req.body,
    );
    const sale = await prisma.sale.findUnique({
      where: { id: d.saleId },
      include: { items: { include: { product: true } } },
    });
    if (
      !sale ||
      (req.user.role === "VENDOR" &&
        !sale.items.some((i) => i.product.vendorId === req.user.id))
    )
      return res.status(404).json({ error: "Sale not found." });
    const payment = await prisma.$transaction(async (tx) => {
      const row = await tx.payment.create({ data: d });
      const paid = await tx.payment.aggregate({
        where: { saleId: sale.id },
        _sum: { amount: true },
      });
      if (Number(paid._sum.amount ?? 0) >= Number(sale.total))
        await tx.sale.update({
          where: { id: sale.id },
          data: { paymentStatus: "PAID" },
        });
      return row;
    });
    res.status(201).json(payment);
  }),
);

app.get(
  "/api/users",
  admin,
  asyncRoute(async (_req, res) =>
    res.json(
      await prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          active: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      }),
    ),
  ),
);
app.post(
  "/api/users",
  admin,
  asyncRoute(async (req, res) => {
    const d = required(
      z.object({
        name: z.string().trim().min(2),
        email: z.string().email(),
        password: z.string().min(10),
        role: z.enum(["ADMIN", "USER", "VENDOR"]),
      }),
      req.body,
    );
    const row = await prisma.user.create({
      data: {
        ...d,
        email: d.email.toLowerCase(),
        passwordHash: await bcrypt.hash(d.password, 12),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
      },
    });
    res.status(201).json(row);
  }),
);
app.patch(
  "/api/users/:id",
  admin,
  asyncRoute(async (req, res) => {
    const d = required(
      z.object({
        role: z.enum(["ADMIN", "USER", "VENDOR"]).optional(),
        active: z.boolean().optional(),
        name: z.string().min(2).optional(),
      }),
      req.body,
    );
    if (req.params.id === req.user.id && d.active === false)
      return res
        .status(400)
        .json({ error: "You cannot deactivate your own account." });
    res.json(
      await prisma.user.update({
        where: { id: req.params.id },
        data: d,
        select: { id: true, name: true, email: true, role: true, active: true },
      }),
    );
  }),
);
app.get(
  "/api/notifications",
  asyncRoute(async (req, res) =>
    res.json(
      await prisma.notification.findMany({
        where: { userId: req.user.id },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ),
  ),
);
app.patch(
  "/api/notifications/:id/read",
  asyncRoute(async (req, res) => {
    const n = await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user.id },
      data: { readAt: new Date() },
    });
    res.json({ updated: n.count });
  }),
);

app.use((err, _req, res, _next) => {
  if (err instanceof z.ZodError)
    return res
      .status(400)
      .json({
        error: "Check the submitted fields.",
        details: err.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      });
  const e = err;
  if (e.code === "P2002")
    return res.status(409).json({ error: "That value is already in use." });
  if (e.code === "P2025")
    return res.status(404).json({ error: "Record not found." });
  if (["P1000", "P1001", "P1002", "P1017"].includes(e.code)) {
    console.error("Database connection error:", {
      code: e.code,
      message: e.message,
    });
    return res.status(503).json({
      error: "The database is unavailable. Check DATABASE_URL and confirm PostgreSQL is running.",
    });
  }
  console.error("API error:", {
    name: e.name,
    code: e.code,
    message: e.message,
    stack: e.stack,
  });
  res
    .status(e.status ?? 500)
    .json({
      error: e.status ? e.message : "Something went wrong. Please try again.",
    });
});

const port = Number(process.env.PORT ?? 3000);
if (process.env.NODE_ENV !== "production")
  app.listen(port, () => console.log(`Stockwise API listening on ${port}`));
export default app;
