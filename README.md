# Qore

[![CI](https://github.com/MaxPoshyvak/Qore-B2B/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MaxPoshyvak/Qore-B2B/actions/workflows/ci.yml)

An ordering app for restaurants. Guests scan a QR code at the table, order into a shared cart and split the bill. The restaurant manages its menu, tables and orders from a dashboard.

**[Live site](https://www.useqore.app)** · **[Demo menu](https://www.useqore.app/demo/menu)**

This is my personal project. I built most of it from August to October 2026 to learn how a full product works, from the database to payments. It is a demo and is not used by real restaurants yet.

<p align="center">
  <img src="docs/screenshots/guest-menu.webp" alt="Guest menu on a phone" width="32%" />
  <img src="docs/screenshots/guest-dish.webp" alt="Choosing options for a dish" width="32%" />
  <img src="docs/screenshots/guest-cart.webp" alt="Cart shared by two guests at one table" width="32%" />
</p>

![Live orders in the restaurant dashboard](docs/screenshots/dashboard-orders.webp)

<details>
<summary>Menu editor</summary>

![Menu editor in the restaurant dashboard](docs/screenshots/dashboard-menu.webp)

</details>

## What it does

**For guests**

- Open the menu from a QR code, no app needed
- Add dishes to one shared cart with other people at the table
- Pay the whole bill, split it equally or pay only for selected dishes

**For the restaurant**

- Edit the menu, categories, options and happy hours
- See new orders and move them through statuses
- Kitchen screen that opens with a PIN
- Table reservations and guest feedback
- Free and paid plans through Stripe

**AI features**

- Write a dish description from a short prompt
- Suggest a dish that fits what is already in the cart

## Stack

| Part | Tools |
| --- | --- |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, TanStack Query, Zustand |
| Backend | NestJS, TypeScript, Zod |
| Database | PostgreSQL, Prisma |
| Payments | Stripe Checkout, subscriptions and webhooks |
| AI | OpenRouter |
| Repo | Turborepo, Bun workspaces, GitHub Actions |

## How the code is organised

```
apps/frontend       Next.js app: guest menu, dashboard, landing page
apps/backend        NestJS API, one module per feature (orders, cart, payments, menu...)
packages/types      Zod schemas and types shared by frontend and backend
packages/database   Prisma schema, migrations and client
```

## A few decisions

- **Shared types.** The frontend and the API use the same Zod schemas, so a changed field breaks the build and not the app.
- **Payments are confirmed on the server.** The API listens to signed Stripe webhooks and asks Stripe about the session itself. It never trusts what the browser says about a payment.
- **Polling, not WebSockets.** The cart and orders refresh every few seconds. It is simple and enough for one table. WebSockets would be the next step.

## Tests

- **Unit tests** cover email verification, prices and splitting the bill, plans, time zones and AI prompts.
- **Database tests** run payments, orders and reservations against a real PostgreSQL.
- **GitHub Actions** builds both apps, runs lint, type checks and backend tests, and checks that the migrations match the schema on every pull request.

## Run it locally

You need Bun 1.3+ and PostgreSQL 15+ with an empty database called `qore_db`.

```bash
git clone https://github.com/MaxPoshyvak/Qore-B2B.git
cd Qore-B2B
bun install

cp apps/frontend/.env.example apps/frontend/.env.local
cp apps/backend/.env.example apps/backend/.env
cp packages/database/.env.example packages/database/.env
```

Set `DATABASE_URL` in all three files and your own `JWT_SECRET` in the backend one. The example Stripe, OpenRouter, Cloudinary and SMTP values let the app start; replace them to use payments, AI, image uploads and emails.

```bash
cd packages/database
bunx prisma migrate deploy
cd ../..

bun run build:backend
bun run db:seed
bun run dev
```

Frontend: http://localhost:3000 · Demo menu: http://localhost:3000/demo/menu · API: http://localhost:3001/api

Backend tests:

```bash
cd apps/backend
bun run test
```

Database tests are skipped by default. To run them too, set `TEST_DATABASE_URL` to an empty local database with the migrations applied.

How to change the database: [docs/database-migrations.md](docs/database-migrations.md)

## What is missing

- Integrations with POS systems
- End-to-end tests in the browser
- Real-time updates without polling

I use AI tools (Claude Code) while coding and review what they write.
