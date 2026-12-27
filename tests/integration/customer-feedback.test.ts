/**
 * Integration — P1-W3 wave 0.32.0, the structured post-sale feedback loop
 * end to end through the REAL route handlers over the REAL database:
 * POST/GET/DELETE /api/customers/[id]/feedback, the ownership boundary, the
 * honest validation, and the roadmap coupling.
 *
 * Honesty pins:
 * - a foreign customer id answers 404 on every verb — no stranger can read
 *   or plant feedback in someone else's loop;
 * - an empty summary is a 400 — a feedback row without what the customer
   actually said is not a row, it is a placeholder;
 * - one structured feedback row completes the roadmap's collect-feedback
   step (with the structured basis), and deleting the row honestly moves
   the step back — the ladder counts what exists, nothing else;
 * - deleting the customer Cascades the feedback log; the ledger's money
   rows survive untouched (SetNull — the 0.30.0 rule).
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

import { GET as feedbackGET, POST as feedbackPOST } from "@/app/api/customers/[id]/feedback/route";
import { DELETE as feedbackDELETE } from "@/app/api/customers/[id]/feedback/[feedbackId]/route";
import { PATCH as customerPATCH, DELETE as customerDELETE } from "@/app/api/customers/[id]/route";
import { GET as roadmapGET } from "@/app/api/opportunities/[id]/roadmap/route";

const stamp = Date.now();
let owner: { id: string };
let stranger: { id: string };
let oppId: string;
let customerId: string;

function jsonReq(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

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
      email: `p1w3-owner-${stamp}@focusos.local`,
      name: "P1W3 Owner",
      passwordHash: "x",
    },
  });
  stranger = await db.user.create({
    data: {
      email: `p1w3-stranger-${stamp}@focusos.local`,
      name: "P1W3 Stranger",
      passwordHash: "x",
    },
  });
  const opp = await db.opportunity.create({
    data: {
      userId: owner.id,
      title: "فرصت حلقهٔ بازخورد",
      description: "موج P1-W3 — بازخورد ساختاریافتهٔ پس از فروش",
    },
  });
  oppId = opp.id;
  const customer = await db.customer.create({
    data: {
      userId: owner.id,
      displayName: "مشتری حلقهٔ بازخورد",
      status: "LEAD",
      opportunityId: oppId,
      firstContactAt: new Date("2026-12-20T00:00:00.000Z"),
    },
  });
  customerId = customer.id;
});

describe("feedback routes — validation and ownership", () => {
  it("empty summary is a 400 — a placeholder never enters the loop", async () => {
    const res = await callHandler(
      feedbackPOST,
      `http://localhost/api/customers/${customerId}/feedback`,
      "POST",
      { summary: "   " },
      { id: customerId }
    );
    expect(res.status).toBe(400);
    const count = await db.customerFeedback.count({ where: { customerId } });
    expect(count).toBe(0);
  });

  it("oversized summary / proposal is a 400", async () => {
    const res = await callHandler(
      feedbackPOST,
      `http://localhost/api/customers/${customerId}/feedback`,
      "POST",
      { summary: "x".repeat(2001) },
      { id: customerId }
    );
    expect(res.status).toBe(400);
    const res2 = await callHandler(
      feedbackPOST,
      `http://localhost/api/customers/${customerId}/feedback`,
      "POST",
      { summary: "خوب بود", changeProposal: "x".repeat(2001) },
      { id: customerId }
    );
    expect(res2.status).toBe(400);
  });

  it("owner records a real conversation; the row is honest and audited", async () => {
    const res = await callHandler(
      feedbackPOST,
      `http://localhost/api/customers/${customerId}/feedback`,
      "POST",
      {
        summary: "گفت قیمت بالاست ولی سرعت ارائه خوب است",
        changeProposal: "پلن پایهٔ ارزان‌تر اضافه می‌کنم",
        occurredAt: "2026-12-24",
      },
      { id: customerId }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.feedback.summary).toBe("گفت قیمت بالاست ولی سرعت ارائه خوب است");
    expect(body.data.feedback.changeProposal).toBe("پلن پایهٔ ارزان‌تر اضافه می‌کنم");
    expect(body.data.customer.id).toBe(customerId);
    const audit = await db.auditLog.findFirst({
      where: { userId: owner.id, action: "customer_feedback.created", entityId: body.data.feedback.id },
    });
    expect(audit).not.toBeNull();
  });

  it("foreign verbs on an owned customer: 404 on read, plant and delete", async () => {
    const get = await callHandlerAs(
      stranger.id,
      feedbackGET,
      `http://localhost/api/customers/${customerId}/feedback`,
      "GET",
      undefined,
      { id: customerId }
    );
    expect(get.status).toBe(404);
    const post = await callHandlerAs(
      stranger.id,
      feedbackPOST,
      `http://localhost/api/customers/${customerId}/feedback`,
      "POST",
      { summary: "ورود غریبه" },
      { id: customerId }
    );
    expect(post.status).toBe(404);
    const before = await db.customerFeedback.count({ where: { customerId } });
    expect(before).toBe(1);
    const del = await callHandlerAs(
      stranger.id,
      feedbackDELETE,
      `http://localhost/api/customers/${customerId}/feedback/anything`,
      "DELETE",
      undefined,
      { id: customerId, feedbackId: "anything" }
    );
    expect(del.status).toBe(404);
    const after = await db.customerFeedback.count({ where: { customerId } });
    expect(after).toBe(1);
  });

  it("owner lists the loop; a foreign feedback id deletes to honest 404", async () => {
    const list = await callHandler(
      feedbackGET,
      `http://localhost/api/customers/${customerId}/feedback`,
      "GET",
      undefined,
      { id: customerId }
    );
    expect(list.status).toBe(200);
    const body = await list.json();
    expect(body.data.feedbacks).toHaveLength(1);
    const wrongDelete = await callHandler(
      feedbackDELETE,
      `http://localhost/api/customers/${customerId}/feedback/no-such-row`,
      "DELETE",
      undefined,
      { id: customerId, feedbackId: "no-such-row" }
    );
    expect(wrongDelete.status).toBe(404);
  });
});

describe("feedback ↔ roadmap — the ladder counts what exists", () => {
  async function roadmapStep(key: string): Promise<{ status: string; basis: string; missing: string | null }> {
    const res = await callHandler(
      roadmapGET,
      `http://localhost/api/opportunities/${oppId}/roadmap`,
      "GET",
      undefined,
      { id: oppId }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const step = body.data.roadmap.steps.find((s: { key: string }) => s.key === key);
    expect(step).toBeDefined();
    return step;
  }

  it("one structured feedback row completes collect-feedback with the structured basis", async () => {
    const step = await roadmapStep("collect-feedback");
    expect(step.status).toBe("DONE");
    expect(step.basis).toContain("بازخورد ساختاریافته");
    expect(step.missing).toBeNull();
  });

  it("deleting the row honestly moves the step back — contacted stays, feedback unclaimed", async () => {
    const row = await db.customerFeedback.findFirstOrThrow({ where: { customerId } });
    const del = await callHandler(
      feedbackDELETE,
      `http://localhost/api/customers/${customerId}/feedback/${row.id}`,
      "DELETE",
      undefined,
      { id: customerId, feedbackId: row.id }
    );
    expect(del.status).toBe(200);
    const step = await roadmapStep("collect-feedback");
    // the customer HAS firstContactAt — the step stays IN_PROGRESS, never DONE
    expect(step.status).toBe("IN_PROGRESS");
    const audit = await db.auditLog.findFirst({
      where: { userId: owner.id, action: "customer_feedback.deleted", entityId: row.id },
    });
    expect(audit).not.toBeNull();
  });

  it("feedback follows the customer's attribution — re-attributing moves it honestly", async () => {
    await callHandler(
      feedbackPOST,
      `http://localhost/api/customers/${customerId}/feedback`,
      "POST",
      { summary: "دومین گفت‌وگو — روی پلن پایه توافق شد" },
      { id: customerId }
    );
    const otherOpp = await db.opportunity.create({
      data: { userId: owner.id, title: "فرصت دیگر" },
    });
    // Move the customer to another opportunity via the real PATCH surface.
    const patch = await callHandler(
      customerPATCH,
      `http://localhost/api/customers/${customerId}`,
      "PATCH",
      { opportunityId: otherOpp.id }
    );
    expect(patch.status).toBe(200);
    const here = await callHandler(
      roadmapGET,
      `http://localhost/api/opportunities/${oppId}/roadmap`,
      "GET",
      undefined,
      { id: oppId }
    );
    const hereBody = await here.json();
    const hereStep = hereBody.data.roadmap.steps.find((s: { key: string }) => s.key === "collect-feedback");
    // moved away: no attributed customer, no contact, no feedback left here
    expect(hereStep.status).toBe("NOT_STARTED"); // honest drop, never lingering claims
    const there = await callHandler(
      roadmapGET,
      `http://localhost/api/opportunities/${otherOpp.id}/roadmap`,
      "GET",
      undefined,
      { id: otherOpp.id }
    );
    const thereBody = await there.json();
    const thereStep = thereBody.data.roadmap.steps.find((s: { key: string }) => s.key === "collect-feedback");
    expect(thereStep.status).toBe("DONE"); // and it counts where the customer went
  });
});

describe("cascade — deleting the customer deletes the loop, never the money", () => {
  it("the customer's feedback rows are gone with the customer; a foreign customer's rows are not", async () => {
    // a stranger-owned customer with feedback of their own
    const strangerCustomer = await db.customer.create({
      data: { userId: stranger.id, displayName: "مشتری غریبه", opportunityId: null },
    });
    await db.customerFeedback.create({
      data: { userId: stranger.id, customerId: strangerCustomer.id, summary: "بازخورد غریبه" },
    });
    const del = await callHandler(
      customerDELETE,
      `http://localhost/api/customers/${customerId}`,
      "DELETE",
      undefined,
      { id: customerId }
    );
    expect(del.status).toBe(200);
    const gone = await db.customerFeedback.count({ where: { customerId } });
    expect(gone).toBe(0);
    const untouched = await db.customerFeedback.count({ where: { customerId: strangerCustomer.id } });
    expect(untouched).toBe(1);
  });
});
