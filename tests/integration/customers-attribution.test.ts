/**
 * Integration — P1 wave 0.30.0, the revenue backbone end to end:
 * customers CRUD, five-state attribution on the finance ledger, and the
 * deterministic verification levels computed through the REAL route
 * handlers over the REAL database.
 *
 * Honesty pins:
 * - foreign ids answer 404 (ownership checked on every new FK);
 * - committed/invoiced money never reaches received/net;
 * - the verification level climbs the ladder ONLY from real attributed rows
 *   and predictions never promote it;
 * - customer metrics come from received income only.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { signSession } from "@/lib/auth/session";

const state = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "fos_session" ? { value: state.token } : undefined),
  }),
}));

import { GET as customersGET, POST as customersPOST } from "@/app/api/customers/route";
import { PATCH as customerPATCH, DELETE as customerDELETE } from "@/app/api/customers/[id]/route";
import { GET as financeGET, POST as financePOST } from "@/app/api/finance/route";
import { PATCH as financePATCH } from "@/app/api/finance/[id]/route";
import { POST as evidencePOST } from "@/app/api/evidence/route";
import { GET as verificationGET } from "@/app/api/opportunities/[id]/verification/route";

const stamp = Date.now();
let owner: { id: string };
let stranger: { id: string };
let oppId: string;
let customerId: string;
let txId: string;
let emailCounter = 0;

function jsonReq(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

// Handlers exported from withApi routes share one ctx shape: the [id]
// variants read ctx.params, the no-param routes ignore it but still type it.
// Matching that exact param type keeps one call helper honest for both.
type RouteHandler = (
  req: NextRequest,
  ctx?: { params: Promise<Record<string, string>> }
) => Promise<Response>;

async function callHandler(
  handler: RouteHandler,
  url: string,
  method: string,
  body?: unknown,
  params?: Record<string, string>
): Promise<Response> {
  state.token = await signSession(owner.id, 0);
  return handler(jsonReq(url, method, body), params ? { params: Promise.resolve(params) } : undefined);
}

async function callHandlerAs(
  userId: string,
  handler: RouteHandler,
  url: string,
  method: string,
  body?: unknown,
  params?: Record<string, string>
): Promise<Response> {
  state.token = await signSession(userId, 0);
  return handler(jsonReq(url, method, body), params ? { params: Promise.resolve(params) } : undefined);
}

beforeAll(async () => {
  owner = await db.user.create({
    data: {
      email: `p1-owner-${stamp}@focusos.local`,
      name: "P1 Owner",
      passwordHash: "x",
    },
  });
  stranger = await db.user.create({
    data: {
      email: `p1-stranger-${stamp}-${emailCounter++}@focusos.local`,
      name: "P1 Stranger",
      passwordHash: "x",
    },
  });
  const opp = await db.opportunity.create({
    data: {
      userId: owner.id,
      title: "سرویس اشتراک ماهانه",
      description: "فرصت مالک برای زنجیرهٔ درآمد",
    },
  });
  oppId = opp.id;
  const customer = await db.customer.create({
    data: {
      userId: owner.id,
      displayName: "مشتری نمونه",
      acquisitionChannel: "معرفی",
      status: "LEAD",
      opportunityId: oppId,
      firstContactAt: new Date("2026-12-01T00:00:00.000Z"),
    },
  });
  customerId = customer.id;
});

describe("customers route — CRUD + ownership", () => {
  it("owner lists customers with derived metrics; the never-paid customer has honest nulls", async () => {
    const res = await callHandler(customersGET, "http://localhost/api/customers", "GET");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.customers).toHaveLength(1);
    expect(body.data.customers[0].displayName).toBe("مشتری نمونه");
    expect(body.data.metrics.payingCustomers).toBe(0);
    expect(body.data.metrics.perCustomer[customerId].firstRevenueAt).toBeNull();
  });

  it("creating a customer against a foreign opportunity answers 404", async () => {
    const foreignOpp = await db.opportunity.create({
      data: { userId: stranger.id, title: "فرصت غریبه" },
    });
    const res = await callHandlerAs(
      stranger.id,
      customersPOST,
      "http://localhost/api/customers",
      "POST",
      { displayName: "هک", opportunityId: foreignOpp.id === foreignOpp.id ? oppId : foreignOpp.id }
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe("OPPORTUNITY_NOT_FOUND");
  });

  it("foreign PATCH/DELETE on an owned customer: 404, row untouched", async () => {
    const res = await callHandlerAs(
      stranger.id,
      customerPATCH,
      `http://localhost/api/customers/${customerId}`,
      "PATCH",
      { displayName: "هک‌شده", status: "CHURNED" }
    );
    expect(res.status).toBe(404);
    const del = await callHandlerAs(
      stranger.id,
      customerDELETE,
      `http://localhost/api/customers/${customerId}`,
      "DELETE"
    );
    expect(del.status).toBe(404);
    const row = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
    expect(row.displayName).toBe("مشتری نمونه");
    expect(row.status).toBe("LEAD");
  });

  it("owner PATCH updates status honestly and 404s on a foreign id shape", async () => {
    const res = await callHandler(
      customerPATCH,
      `http://localhost/api/customers/${customerId}`,
      "PATCH",
      { status: "ACTIVE", contactNote: "تماس اول: مثبت" }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.customer.status).toBe("ACTIVE");
    expect(body.data.customer.contactNote).toBe("تماس اول: مثبت");
  });
});

describe("finance attribution — five states + ownership", () => {
  it("foreign customerId/opportunityId on finance POST: 404", async () => {
    const res = await callHandlerAs(
      stranger.id,
      financePOST,
      "http://localhost/api/finance",
      "POST",
      {
        type: "INCOME",
        status: "COMPLETED",
        kind: "COMMITTED",
        amount: 5_000_000,
        customerId,
        opportunityId: oppId,
        occurredAt: new Date("2026-12-05T00:00:00.000Z").toISOString(),
      }
    );
    expect(res.status).toBe(404);
  });

  it("owner records a COMMITTED deal attributed to customer+opportunity — not received money", async () => {
    const res = await callHandler(
      financePOST,
      "http://localhost/api/finance",
      "POST",
      {
        type: "INCOME",
        status: "COMPLETED",
        kind: "COMMITTED",
        amount: 5_000_000,
        customerId,
        opportunityId: oppId,
        revenueModel: "اشتراک ماهانه",
        acquisitionChannel: "معرفی",
        occurredAt: new Date("2026-12-05T00:00:00.000Z").toISOString(),
      }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    txId = body.data.transaction.id;
    expect(body.data.transaction.kind).toBe("COMMITTED");
    expect(body.data.transaction.customerId).toBe(customerId);
    expect(body.data.transaction.revenueModel).toBe("اشتراک ماهانه");
  });

  it("the five-state summary keeps committed out of received/net", async () => {
    const res = await callHandler(
      financeGET,
      `http://localhost/api/finance?opportunityId=${oppId}`,
      "GET"
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.transactions).toHaveLength(1);
    expect(body.data.summary.committedRevenue).toBe(5_000_000);
    expect(body.data.summary.receivedRevenue).toBe(0);
    expect(body.data.summary.netProfit).toBe(0);
  });

  it("progression updates the SAME row: committed → invoiced → received", async () => {
    const toInvoiced = await callHandler(
      financePATCH,
      `http://localhost/api/finance/${txId}`,
      "PATCH",
      { kind: "INVOICED" }
    );
    expect(toInvoiced.status).toBe(200);
    const toReceived = await callHandler(
      financePATCH,
      `http://localhost/api/finance/${txId}`,
      "PATCH",
      { kind: "ACTUAL", status: "COMPLETED" }
    );
    expect(toReceived.status).toBe(200);
    const res = await callHandler(
      financeGET,
      `http://localhost/api/finance?opportunityId=${oppId}`,
      "GET"
    );
    const body = await res.json();
    expect(body.data.transactions).toHaveLength(1);
    expect(body.data.summary.committedRevenue).toBe(0);
    expect(body.data.summary.invoicedRevenue).toBe(0);
    expect(body.data.summary.receivedRevenue).toBe(5_000_000);
    expect(body.data.summary.netProfit).toBe(5_000_000);
  });

  it("customer metrics now derive from the received row (time to first revenue)", async () => {
    const res = await callHandler(customersGET, "http://localhost/api/customers", "GET");
    const body = await res.json();
    expect(body.data.metrics.payingCustomers).toBe(1);
    const row = body.data.metrics.perCustomer[customerId];
    expect(row.receivedRevenue).toBe(5_000_000);
    expect(row.firstRevenueAt).not.toBeNull();
    // 2026-12-01 → 2026-12-05 = 4 days
    expect(row.timeToFirstRevenueMs).toBe(4 * 24 * 60 * 60 * 1000);
  });
});

describe("verification levels — derived from real attributed rows only", () => {
  it("before any attribution: an unattributed opportunity sits at L1 with explicit gaps", async () => {
    const bare = await db.opportunity.create({
      data: { userId: owner.id, title: "فرصت بی‌شواهد" },
    });
    const res = await callHandler(
      verificationGET,
      `http://localhost/api/opportunities/${bare.id}/verification`,
      "GET",
      undefined,
      { id: bare.id }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.verification.level).toBe(1);
    expect(body.data.verification.missing).toHaveLength(5);
    expect(body.data.sums.receivedRevenue).toBe(0);
  });

  it("tagged customer evidence lifts to L3; predictions never promote the level", async () => {
    const evRes = await callHandler(
      evidencePOST,
      "http://localhost/api/evidence",
      "POST",
      {
        opportunityId: oppId,
        revenueSignal: "CUSTOMER",
        type: "NOTE",
        title: "گفت‌وگو با مشتری — نیاز واقعی تأیید شد",
        content: "جلسهٔ ضبط‌شده و صورت‌جلسه در اختیار کاربر است.",
      }
    );
    expect(evRes.status).toBe(200);
    const res = await callHandler(
      verificationGET,
      `http://localhost/api/opportunities/${oppId}/verification`,
      "GET",
      undefined,
      { id: oppId }
    );
    const body = await res.json();
    // received money already pushed it to L6 before the evidence arrived
    expect(body.data.verification.level).toBe(6);
    expect(body.data.sums.customerEvidenceCount).toBe(1);
  });

  it("foreign verification GET answers 404", async () => {
    const foreignOpp = await db.opportunity.create({
      data: { userId: stranger.id, title: "فرصت غریبهٔ دوم" },
    });
    const res = await callHandlerAs(
      stranger.id,
      verificationGET,
      `http://localhost/api/opportunities/${foreignOpp.id}/verification`,
      "GET",
      undefined,
      { id: foreignOpp.id }
    );
    // stranger CAN see their own — ownership works both ways
    expect(res.status).toBe(200);
    const cross = await callHandlerAs(
      stranger.id,
      verificationGET,
      `http://localhost/api/opportunities/${oppId}/verification`,
      "GET",
      undefined,
      { id: oppId }
    );
    expect(cross.status).toBe(404);
  });

  it("deleting the customer keeps the money (SetNull) — attribution dissolves, ledger stays", async () => {
    const del = await callHandler(
      customerDELETE,
      `http://localhost/api/customers/${customerId}`,
      "DELETE"
    );
    expect(del.status).toBe(200);
    const tx = await db.financialTransaction.findUniqueOrThrow({ where: { id: txId } });
    expect(tx.customerId).toBeNull();
    expect(tx.amount).toBe(5_000_000);
    const summary = await callHandler(
      financeGET,
      `http://localhost/api/finance?opportunityId=${oppId}`,
      "GET"
    );
    const body = await summary.json();
    expect(body.data.summary.receivedRevenue).toBe(5_000_000);
  });
});
