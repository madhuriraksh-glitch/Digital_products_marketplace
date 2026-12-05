This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Admin access

Admin login is available at `/admin/login`. The login checks the account's
`role` in the existing MySQL `users` table and uses the existing
`master_market_session` cookie.

To create the first admin:

1. Generate a one-time setup secret, for example with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Set `ADMIN_BOOTSTRAP_SECRET` to that value in the server's `.env.local`.
   Keep it private and use HTTPS when deploying.
3. Restart the app, visit `/admin/setup`, and enter the setup secret along
   with the admin name, email, and a password of at least 12 characters.
4. After the admin account is created, remove `ADMIN_BOOTSTRAP_SECRET` from
   the environment. Setup is also locked once an admin exists.

This creates a bcrypt-hashed admin in the existing `users` table. It does not
create or alter database tables. Do not expose `.env.local` or commit its
secrets.

## PayHere payments

Set these server environment variables before starting checkout:

- `PAYHERE_MERCHANT_ID`: the numeric sandbox merchant ID from PayHere.
- `PAYHERE_MERCHANT_SECRET`: the sandbox merchant secret from PayHere.
- `APP_BASE_URL`: the public HTTPS origin of this application, for example
  `https://market.example.com`. Do not include a path or trailing slash.

Apply the SQL migrations in `database/migrations/` to the MySQL database.
The payment notification endpoint is
`https://your-domain.example/api/payments/notify`; configure it in PayHere
as the notification URL when testing.

Checkout URLs, notification hashes, order amounts, and downloaded files are
validated on the server. A download is only available after an order and its
PayHere payment record are both marked `paid`.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
