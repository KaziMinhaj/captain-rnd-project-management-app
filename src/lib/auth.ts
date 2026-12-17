import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb, schema } from "@/db";

type Auth = ReturnType<typeof build>;

function build(db: Awaited<ReturnType<typeof getDb>>) {
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    // Accounts are created by an Admin only: public sign-up is off.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8 },
    plugins: [nextCookies()],
  });
}

const g = globalThis as unknown as { __auth?: Promise<Auth> };
export const getAuth = (): Promise<Auth> => (g.__auth ??= getDb().then(build));
