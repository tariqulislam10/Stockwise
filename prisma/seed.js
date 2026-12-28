import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { getDatabaseUrl } from "../server/database-url.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: getDatabaseUrl({ direct: true }) }),
});
const users = [
  { name: "Avery Morgan", email: "admin@stockwise.dev", role: "ADMIN" },
  { name: "Jordan Lee", email: "vendor@stockwise.dev", role: "VENDOR" },
  { name: "Sam Rivera", email: "user@stockwise.dev", role: "USER" },
];
const passwordHash = await bcrypt.hash("Stockwise123!", 12);
const created = await Promise.all(
  users.map((u) =>
    prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { ...u, passwordHash },
    }),
  ),
);
const vendor = created.find((u) => u.role === "VENDOR");
const category = await prisma.category.upsert({
  where: { name: "Workspace essentials" },
  update: {},
  create: {
    name: "Workspace essentials",
    description: "Daily-use workspace products",
  },
});
for (const product of [
  {
    sku: "STW-001",
    name: "Field notes set",
    price: 18,
    costPrice: 7,
    quantity: 42,
    reorderLevel: 8,
  },
  {
    sku: "STW-002",
    name: "Desk organizer",
    price: 34,
    costPrice: 14,
    quantity: 6,
    reorderLevel: 10,
  },
  {
    sku: "STW-003",
    name: "Canvas tote",
    price: 24,
    costPrice: 9,
    quantity: 28,
    reorderLevel: 6,
  },
])
  await prisma.product.upsert({
    where: { sku: product.sku },
    update: {},
    create: { ...product, categoryId: category.id, vendorId: vendor.id },
  });
await prisma.customer.upsert({
  where: { id: "seed-customer" },
  update: {},
  create: {
    id: "seed-customer",
    name: "Northstar Studio",
    email: "hello@northstar.example",
    phone: "+1 555 0100",
  },
});
console.log("Seeded Stockwise demo accounts and sample inventory.");
await prisma.$disconnect();
