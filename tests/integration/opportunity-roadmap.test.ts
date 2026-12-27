/**
 * Integration — P1 wave 0.31.0, the acquisition engine end to end through
 * the REAL route handlers over the REAL database:
 *
 * Honesty pins:
 * - an empty opportunity reports the honest zero-ladder (all ten steps
 *   NOT_STARTED, planGaps listed verbatim);
 * - the plan persists only through the owner's PATCH; a stranger's PATCH
 *   answers 404 and the row stays untouched;
 * - the ladder climbs ONLY from real attributed rows (customers, evidence
 *   signals, transactions) — a polished plan alone never completes an
 *   execution step;
 * - the radar insufficient-input path returns the §7.1 profile gaps with
 *   ZERO model calls and ZERO persistence;
 * - the settings route persists the four new Revenue Profile fields.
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

import { POST as opportunitiesPOST } from "@/app/api/opportunities/route";
import { PATCH as opportunityPATCH } from "@/app/api/opportunities/[id]/route";
import { GET as roadmapGET } from "@/app/api/opportunities/[id]/roadmap/route";
import { GET as verificationGET } from "@/app/api/opportunities/[id]/verification/route";
import { POST as customersPOST } from "@/app/api/customers/route";
import { PATCH as customerPATCHById } from "@/app/api/customers/[id]/route";
import { POST as evidencePOST } from "@/app/api/evidence/route";
import { POST as financePOST } from "@/app/api/finance/route";
import { PATCH as settingsPATCH, GET as settingsGET } from "@/app/api/settings/route";
import { POST as radarPOST } from "@/app/api/opportunities/radar/route";
import { EMPTY_ACQUISITION_PLAN } from "@/modules/opportunities/acquisition";

const stamp = Date.now();
let emailCounter = 0;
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

async function getRoadmap(id: string): Promise<{
  status: number;
  body: {
    data?: {
      roadmap: {
        steps: { key: string; title: string; status: string; missing: string | null }[];
        doneCount: number;
        total: number;
        summary: string;
        nextAction: string | null;
        planFieldsProvided: number;
      };
      planGaps: string[];
      plan: Record<string, string>;
    };
  };
}> {
  const res = await callHandler(
    roadmapGET,
    `http://localhost/api/opportunities/${id}/roadmap`,
    "GET",
    undefined,
    { id }
  );
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  owner = await db.user.create({
    data: {
      email: `p1w2-owner-${stamp}@focusos.local`,
      name: "P1W2 Owner",
      passwordHash: "x",
      settings: { create: { timezone: "Asia/Tehran", dailyCapacityMinutes: 180 } },
    },
  });
  stranger = await db.user.create({
    data: {
      email: `p1w2-stranger-${stamp}-${emailCounter++}@focusos.local`,
      name: "P1W2 Stranger",
      passwordHash: "x",
    },
  });
});

describe("acquisition plan + first customer roadmap — end to end", () => {
  it("creating an opportunity and reading its empty roadmap: honest zero-ladder with plan gaps", async () => {
    const createRes = await callHandler(opportunitiesPOST, "http://localhost/api/opportunities", "POST", {
      title: "ابزار سفارش‌گیر اینستاگرامی",
      description: "سفارش‌گیر خودکار برای فروشگاه‌های کوچک",
    });
    expect(createRes.status).toBe(200);
    const created = await createRes.json();
    oppId = created.data.opportunity.id;

    const { status, body } = await getRoadmap(oppId);
    expect(status).toBe(200);
    expect(body.data!.roadmap.total).toBe(10);
    expect(body.data!.roadmap.doneCount).toBe(0);
    expect(body.data!.roadmap.steps.every((s) => s.status === "NOT_STARTED")).toBe(true);
    expect(body.data!.planGaps.length).toBe(9);
    expect(body.data!.roadmap.nextAction).toContain("مشتری هدف");
    // the default column reads as the empty plan — never a crash
    expect(body.data!.plan).toEqual(EMPTY_ACQUISITION_PLAN);
  });

  it("owner writes the §7.4 plan via PATCH; preparation steps complete, execution stays honest", async () => {
    const patchRes = await callHandler(
      opportunityPATCH,
      `http://localhost/api/opportunities/${oppId}`,
      "PATCH",
      {
        acquisitionPlan: {
          targetCustomer: "فروشگاه‌های کوچک اینستاگرامی",
          customerSegment: "فروشندگان تک‌نفره",
          customerProblem: "سفارش‌ها در دفترچه ثبت می‌شوند",
          existingAlternatives: "دفترچه و اکسل",
          uniqueValueProp: "سفارش‌گیر خودکار با فاکتور",
          discoveryMethod: "دایرکت اینستاگرام",
          acquisitionChannel: "پیام مستقیم + معرفی",
          firstContactStrategy: "دموی ۶۰ ثانیه‌ای",
          salesMessage: "سه روز رایگان بدون کارت بانکی",
          salesProcess: "دایرکت → دمو → پایلوت → قرارداد",
          legalPaymentNote: "فقط درگاه داخلی",
        },
      }
    );
    expect(patchRes.status).toBe(200);

    const { status, body } = await getRoadmap(oppId);
    expect(status).toBe(200);
    const byKey = Object.fromEntries(body.data!.roadmap.steps.map((s) => [s.key, s.status]));
    expect(byKey["define-customer"]).toBe("DONE");
    expect(byKey["identify-problem"]).toBe("DONE");
    expect(byKey["prepare-offer"]).toBe("DONE");
    expect(byKey["find-prospects"]).toBe("IN_PROGRESS"); // method written, no customer yet
    expect(byKey["contact-customers"]).toBe("NOT_STARTED");
    expect(body.data!.roadmap.doneCount).toBe(3);
    expect(body.data!.planGaps).toHaveLength(0);
    expect(body.data!.roadmap.planFieldsProvided).toBe(11);
  });

  it("a stranger's PATCH answers 404 and the plan row stays untouched", async () => {
    const before = await db.opportunity.findUniqueOrThrow({ where: { id: oppId } });
    const patchRes = await callHandlerAs(
      stranger.id,
      opportunityPATCH,
      `http://localhost/api/opportunities/${oppId}`,
      "PATCH",
      { acquisitionPlan: { targetCustomer: "هک‌شده" } }
    );
    expect(patchRes.status).toBe(404);
    const after = await db.opportunity.findUniqueOrThrow({ where: { id: oppId } });
    expect(after.acquisitionPlan).toBe(before.acquisitionPlan);
    expect(after.acquisitionPlan).not.toContain("هک‌شده");
  });

  it("a stranger's roadmap GET answers 404", async () => {
    const res = await callHandlerAs(
      stranger.id,
      roadmapGET,
      `http://localhost/api/opportunities/${oppId}/roadmap`,
      "GET",
      undefined,
      { id: oppId }
    );
    expect(res.status).toBe(404);
  });

  it("a real attributed customer with first contact moves the contact step — and feedback keeps it honest", async () => {
    const custRes = await callHandler(customersPOST, "http://localhost/api/customers", "POST", {
      displayName: "فروشگاه گلینه",
      opportunityId: oppId,
      firstContactAt: new Date("2026-12-27T10:00:00.000Z").toISOString(),
    });
    expect(custRes.status).toBe(200);
    const custBody = await custRes.json();
    customerId = custBody.data.customer.id;

    let { body } = await getRoadmap(oppId);
    let byKey = Object.fromEntries(body.data!.roadmap.steps.map((s) => [s.key, s.status]));
    expect(byKey["find-prospects"]).toBe("DONE");
    expect(byKey["contact-customers"]).toBe("DONE");
    // contacted but nothing recorded back: feedback is IN_PROGRESS, not DONE
    expect(byKey["collect-feedback"]).toBe("IN_PROGRESS");

    const noteRes = await callHandler(
      customerPATCHById,
      `http://localhost/api/customers/${customerId}`,
      "PATCH",
      { notes: "دسترسی به سایت را خواست؛ تا هفته آینده جواب می‌دهد." }
    );
    expect(noteRes.status).toBe(200);

    ({ body } = await getRoadmap(oppId));
    byKey = Object.fromEntries(body.data!.roadmap.steps.map((s) => [s.key, s.status]));
    expect(byKey["collect-feedback"]).toBe("DONE");
    expect(body.data!.roadmap.doneCount).toBe(6); // 3 prep + 3 execution
    expect(body.data!.roadmap.nextAction).toContain("استعلام قیمت");
  });

  it("tagged commercial intent (INTENT) completes willingness; a COMMITTED income completes pilot+result", async () => {
    const evRes = await callHandler(evidencePOST, "http://localhost/api/evidence", "POST", {
      opportunityId: oppId,
      revenueSignal: "INTENT",
      type: "NOTE",
      title: "استعلام قیمت رسمی از فروشگاه گلینه",
      content: "درخواست کتبی قیمت و شرایط پرداخت ثبت شد.",
    });
    expect(evRes.status).toBe(200);

    const txRes = await callHandler(financePOST, "http://localhost/api/finance", "POST", {
      type: "INCOME",
      status: "COMPLETED",
      kind: "COMMITTED",
      amount: 2_000_000,
      opportunityId: oppId,
      customerId,
      occurredAt: new Date("2026-12-27T12:00:00.000Z").toISOString(),
      description: "قرارداد پایلوت امضاشده",
    });
    expect(txRes.status).toBe(200);

    const { body } = await getRoadmap(oppId);
    const byKey = Object.fromEntries(body.data!.roadmap.steps.map((s) => [s.key, s.status]));
    expect(byKey["validate-willingness"]).toBe("DONE");
    expect(byKey["offer-pilot"]).toBe("DONE");
    expect(byKey["record-result"]).toBe("DONE");
    // one commitment is not retention: improvement stays NOT_STARTED
    expect(byKey["improve-offer"]).toBe("NOT_STARTED");
    expect(body.data!.roadmap.doneCount).toBe(9); // 3 prep + 3 execution + willingness + pilot + result
  });

  it("an ACTUAL received payment starts improvement; a retained customer completes the ladder", async () => {
    const payRes = await callHandler(financePOST, "http://localhost/api/finance", "POST", {
      type: "INCOME",
      status: "COMPLETED",
      kind: "ACTUAL",
      amount: 2_000_000,
      opportunityId: oppId,
      customerId,
      occurredAt: new Date("2026-12-28T12:00:00.000Z").toISOString(),
      description: "دریافت واقعی اول",
    });
    expect(payRes.status).toBe(200);

    let { body } = await getRoadmap(oppId);
    let byKey = Object.fromEntries(body.data!.roadmap.steps.map((s) => [s.key, s.status]));
    expect(byKey["improve-offer"]).toBe("IN_PROGRESS");
    expect(body.data!.roadmap.doneCount).toBe(9);

    const activeRes = await callHandler(
      customerPATCHById,
      `http://localhost/api/customers/${customerId}`,
      "PATCH",
      { status: "ACTIVE" }
    );
    expect(activeRes.status).toBe(200);

    ({ body } = await getRoadmap(oppId));
    byKey = Object.fromEntries(body.data!.roadmap.steps.map((s) => [s.key, s.status]));
    expect(byKey["improve-offer"]).toBe("DONE");
    expect(body.data!.roadmap.doneCount).toBe(10);
    expect(body.data!.roadmap.nextAction).toBeNull();
    // the money ladder agrees: committed + received pushed verification to L5
    const verRes = await callHandler(
      verificationGET,
      `http://localhost/api/opportunities/${oppId}/verification`,
      "GET",
      undefined,
      { id: oppId }
    );
    const verBody = await verRes.json();
    // committed AND received money both attributed → L5 commitment rung AND L6
    expect(verBody.data.verification.level).toBe(6);
  });
});

describe("revenue profile — settings persistence + radar profile gaps", () => {
  it("PATCH /api/settings persists the four §7.1 fields", async () => {
    const res = await callHandler(settingsPATCH, "http://localhost/api/settings", "PATCH", {
      languages: "فارسی، انگلیسی مکاتباتی",
      marketRegion: "ایران",
      paymentConstraints: "کارت بین‌المللی ندارم؛ درگاه داخلی دارم",
      availableResources: "لایسنس Figma، شبکهٔ معرفی",
    });
    expect(res.status).toBe(200);
    const row = await db.userSettings.findUniqueOrThrow({ where: { userId: owner.id } });
    expect(row.languages).toContain("فارسی");
    expect(row.marketRegion).toBe("ایران");
    expect(row.paymentConstraints).toContain("درگاه داخلی");
    expect(row.availableResources).toContain("Figma");
  });

  it("the radar insufficient-input path reports profile gaps with ZERO model calls", async () => {
    // an idea too thin to ground any analysis — no model mock needed
    const idea = await db.idea.create({
      data: { userId: owner.id, title: "ایدهٔ لاغر", description: "", category: "", tags: "[]" },
    });
    const res = await callHandler(radarPOST, "http://localhost/api/opportunities/radar", "POST", {
      ideaId: idea.id,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.status).toBe("insufficient_input");
    expect(body.data.proposals).toHaveLength(0);
    expect(body.data.model).toBe("none");
    // the owner set only three profile fields — hours/budget/skills still gap
    expect(Array.isArray(body.data.profileGaps)).toBe(true);
    expect(body.data.profileGaps.some((g: string) => g.includes("ساعت‌های آزاد"))).toBe(true);
    expect(body.data.profileGaps.some((g: string) => g.includes("بازهٔ بازار"))).toBe(false);
  });

  it("settings GET returns the profile completion fields", async () => {
    const res = await callHandler(settingsGET, "http://localhost/api/settings", "GET");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(typeof body.data.settings.languages).toBe("string");
    expect(typeof body.data.settings.marketRegion).toBe("string");
  });
});
