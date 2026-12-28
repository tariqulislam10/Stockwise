import { prisma } from "../db.js";

export async function recordMovement(input, user) {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: input.productId },
    });
    if (!product || (user.role === "VENDOR" && product.vendorId !== user.id))
      throw Object.assign(new Error("Product not found or unavailable."), {
        status: 404,
      });
    if (input.kind === "OUT") {
      const changed = await tx.product.updateMany({
        where: { id: product.id, quantity: { gte: input.quantity } },
        data: { quantity: { decrement: input.quantity } },
      });
      if (!changed.count)
        throw Object.assign(
          new Error("There is not enough stock for this adjustment."),
          { status: 409 },
        );
    } else {
      await tx.product.update({
        where: { id: product.id },
        data: { quantity: { increment: input.quantity } },
      });
    }
    const updated = await tx.product.findUniqueOrThrow({
      where: { id: product.id },
    });
    const movement = await tx.stockMovement.create({
      data: { ...input, userId: user.id },
    });
    if (updated.quantity <= updated.reorderLevel)
      await tx.notification.create({
        data: {
          userId: user.id,
          title: "Low stock",
          message: `${updated.name} has ${updated.quantity} units remaining.`,
        },
      });
    return movement;
  });
}

export async function createSale(input, user) {
  return prisma.$transaction(async (tx) => {
    const products = await Promise.all(
      input.items.map((item) =>
        tx.product.findUnique({ where: { id: item.productId } }),
      ),
    );
    for (let i = 0; i < products.length; i++) {
      const product = products[i];
      if (!product || (user.role === "VENDOR" && product.vendorId !== user.id))
        throw Object.assign(new Error("A product is unavailable."), {
          status: 400,
        });
      if (product.quantity < input.items[i].quantity)
        throw Object.assign(
          new Error(`Insufficient stock for ${product.name}.`),
          { status: 409 },
        );
    }
    const total = products.reduce(
      (sum, product, i) =>
        sum + Number(product.price) * input.items[i].quantity,
      0,
    );
    const sale = await tx.sale.create({
      data: {
        reference: `S-${Date.now().toString(36).toUpperCase()}`,
        customerId: input.customerId || null,
        createdById: user.id,
        total,
        items: {
          create: products.map((product, i) => ({
            productId: product.id,
            quantity: input.items[i].quantity,
            unitPrice: product.price,
          })),
        },
      },
      include: { items: true },
    });
    for (let i = 0; i < products.length; i++) {
      const changed = await tx.product.updateMany({
        where: {
          id: products[i].id,
          quantity: { gte: input.items[i].quantity },
        },
        data: { quantity: { decrement: input.items[i].quantity } },
      });
      if (!changed.count)
        throw Object.assign(
          new Error(`Insufficient stock for ${products[i].name}.`),
          { status: 409 },
        );
      await tx.stockMovement.create({
        data: {
          productId: products[i].id,
          userId: user.id,
          kind: "OUT",
          quantity: input.items[i].quantity,
          note: `Sale ${sale.reference}`,
        },
      });
    }
    return sale;
  });
}
