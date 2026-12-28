<img width="1917" height="917" alt="image" src="https://github.com/user-attachments/assets/e4929057-eb8d-4be9-9bbe-4caeae90d109" />
<img width="1896" height="913" alt="image" src="https://github.com/user-attachments/assets/426b4381-856d-4619-b941-34bbfed8f3dd" />

# Live Website
https://stockwise-2026.vercel.app/

# Stockwise — Inventory Management

A responsive inventory workspace built with React and JSX, Tailwind CSS, Express, PostgreSQL, and Prisma ORM. Stockwise provides role-based access for administrators, vendors, and read-only users; product, category, and customer management; stock adjustments; sales and payments; notifications; and spreadsheet/print exports.

## Features

- JWT authentication with bcrypt password hashing and role checks (`ADMIN`, `VENDOR`, `USER`).
- Role-aware dashboard metrics, sales trend, low stock indicators, and recent sales.
- Product catalog with SKU uniqueness, search, categories, prices, and reorder levels.
- Category and customer management APIs.
- Stock in/out ledger with transactional quantity adjustments.
- Sales that atomically validate and deduct inventory, then record stock movements.
- Payment records that update a sale to paid when recorded payments cover the total.
- Per-user low stock notifications.
- Excel `.xlsx` exports and browser print-to-PDF flow.
- Vercel-compatible Express API and Vite static frontend.

## Stack

- JavaScript (ES modules) and React 19 with JSX
- Tailwind CSS 4 with the official Vite plugin
- Vite 8, Express 5, Node.js 22.12+
- PostgreSQL 15+, Prisma ORM 7.10 with `@prisma/adapter-pg`
- Zod 4, Recharts 3, SheetJS `xlsx`

## Project structure

```text
inventory-management/
├── prisma/
│   ├── migrations/20261228000000_init/migration.sql
│   ├── schema.prisma
│   └── seed.js
├── server/
│   ├── auth.js
│   ├── db.js
│   ├── index.js
│   ├── services/inventory.js
│   └── validation.js
├── src/
│   ├── api.js
│   ├── App.jsx
│   ├── WorkspaceSection.jsx
│   ├── main.jsx
│   ├── polish.css
│   └── style.css
├── .env.example
├── .gitignore
├── index.html
├── package.json
├── prisma.config.js
├── server.js
├── vercel.json
└── vite.config.js
```

## Requirements and setup

Use Node.js 22.12 or newer, npm, and PostgreSQL 15 or a hosted PostgreSQL service. Prisma 7 requires `DATABASE_URL`; use the provider's pooled URL for serverless runtime.

```bash
cd inventory-management
npm install
```

In `.env` set your database URL and a unique JWT secret of at least 32 characters:

```dotenv
DATABASE_URL="postgresql://postgres:password@localhost:5432/stockwise?schema=public"
JWT_SECRET="use-a-unique-random-secret-with-at-least-32-characters"
CLIENT_ORIGIN="http://localhost:5173"
VITE_API_URL="/api"
NODE_ENV="development"
```

Apply the committed migration, seed demo records, then start both services:

```bash
npm run db:deploy
npm run db:seed
npm run dev
```

Open `http://localhost:5173`. API health is at `http://localhost:3000/api/health`. For schema development, use `npm run db:migrate` and then `npm run db:generate` as needed.

### Demo accounts

All seeded accounts use `Stockwise123!`:

| Role   | Email                  |
| ------ | ---------------------- |
| Admin  | `admin@stockwise.dev`  |
| Vendor | `vendor@stockwise.dev` |
| User   | `user@stockwise.dev`   |

Change or remove demo credentials before production use.

## API overview

Protected endpoints require `Authorization: Bearer <token>`. Login returns a token. Public registration creates a `USER`; administrators assign privileged roles through `/api/users`. Request bodies are validated with Zod. Errors use `{ "error": "..." }` and validation errors include field details.

| Method                | Endpoint                                | Access                                        |
| --------------------- | --------------------------------------- | --------------------------------------------- |
| POST                  | `/api/auth/login`, `/api/auth/register` | Public                                        |
| GET                   | `/api/me`, `/api/dashboard`             | Signed-in roles                               |
| GET/POST/PATCH/DELETE | `/api/products`                         | Read: all; write: admin/vendor; delete: admin |
| GET/POST/PATCH/DELETE | `/api/categories`                       | Read: all; write: admin/vendor; delete: admin |
| GET/POST/PATCH/DELETE | `/api/customers`                        | Admin/vendor                                  |
| GET/POST              | `/api/stock`                            | Admin/vendor                                  |
| GET/POST              | `/api/sales`                            | Admin/vendor                                  |
| GET/POST              | `/api/payments`                         | Admin/vendor                                  |
| GET/POST/PATCH        | `/api/users`                            | Admin                                         |
| GET/PATCH             | `/api/notifications`                    | Own notifications                             |

Example sale request:

```json
{
  "customerId": "optional-customer-id",
  "items": [{ "productId": "product-id", "quantity": 2 }]
}
```

## Vercel deployment

1. Push the project to GitHub and import it into Vercel.
2. Add a hosted PostgreSQL database and configure `DATABASE_URL`, `JWT_SECRET`, and `CLIENT_ORIGIN` in Vercel settings.
3. Keep the project root at the repository root. `npm run build` writes frontend assets to `public/`; `server.js` exports the Express handler for the Vercel function and `vercel.json` routes `/api/*` to it.
4. Apply committed database migrations as a release step with `npm run db:deploy` against the production database. Do not run development migrations against production.
5. Deploy and verify `/api/health`, sign-in, and role-specific operations.

The app uses stateless Vercel functions and an external database. Excel export is client-side. PDF export opens the browser print dialog so users can select “Save as PDF.”

## Security notes

- Use a unique 32+ character JWT secret; tokens expire after 12 hours.
- Helmet headers, login rate limiting, Zod validation, and bcrypt password hashes are enabled.
- Public registration cannot select privileged roles; admin routes gate user role management.
- Payment records are manual records; no card details or payment processor are handled.
- Before production, add email verification, password recovery, audit logging, and automated abuse monitoring appropriate to your deployment.

## Commands

| Command               | Purpose                              |
| --------------------- | ------------------------------------ |
| `npm run dev`         | Run Vite and Express locally         |
| `npm run build`       | Build the frontend                   |
| `npm start`           | Start Express in production mode     |
| `npm run db:generate` | Generate Prisma Client               |
| `npm run db:migrate`  | Create/apply a development migration |
| `npm run db:deploy`   | Apply committed migrations           |
| `npm run db:seed`     | Add sample data and demo users       |

## Future improvements

- Add edit forms and confirmation flows for CRUD areas.
- Add pagination and server-side date filters for larger catalogs and reports.
- Add automated tests and CI checks before production rollout.
