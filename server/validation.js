import { z } from "zod";

export const productInput = z.object({
  sku: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(1000).optional(),
  price: z.coerce.number().nonnegative(),
  costPrice: z.coerce.number().nonnegative().default(0),
  quantity: z.coerce.number().int().nonnegative().default(0),
  reorderLevel: z.coerce.number().int().nonnegative().default(5),
  categoryId: z.string().optional().nullable(),
});

export const stockMovementInput = z.object({
  productId: z.string().min(1),
  kind: z.enum(["IN", "OUT"]),
  quantity: z.coerce.number().int().positive(),
  note: z.string().max(250).optional(),
});

export const saleInput = z.object({
  customerId: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.coerce.number().int().positive(),
      }),
    )
    .min(1),
});
