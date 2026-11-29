// Verify the WEB (fetch) adapter works against Turso from Node — proves
// the transport switch is functional before deploying.
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL as Web } from "@prisma/adapter-libsql/web";

const env = Object.fromEntries(
  readFileSync("/tmp/fos-tokens.env", "utf8").split("\n").filter(Boolean).map((l) => l.split("="))
);
const db = new PrismaClient({
  adapter: new Web({ url: env.TURSO_URL, authToken: env.TURSO_TOKEN }),
  log: ["error"],
});
const t0 = Date.now();
const users = await db.user.findMany({ take: 3, select: { id: true, email: true } });
console.log(`web adapter OK — ${users.length} users in ${Date.now() - t0}ms`);
const t1 = Date.now();
await db.user.findMany({ take: 3 });
console.log(`second query: ${Date.now() - t1}ms`);
await db.$transaction(async (tx) => {
  const c = await tx.user.count();
  console.log(`interactive transaction OK — user count: ${c}`);
});
console.log("ALL WEB-ADAPTER CHECKS PASSED");
process.exit(0);
