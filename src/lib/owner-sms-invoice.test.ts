import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkSmsReceipt,
  postSmsBatch,
  prepareSmsBatch,
  reconcileSmsUsage,
} from "../../supabase/functions/_shared/sms-usage";
const now = Date.UTC(2026, 11, 15),
  providerId = "s" + "2".repeat(32),
  receipt = {
    provider_id: providerId,
    attempt_id: "x",
    dispatched_at: new Date(now - 3600000).toISOString(),
  };
const batch = {
  id: "batch",
  invoice_id: "in_renew",
  quantity: 3,
  tax_rate: "txr_vat",
  owner_id: "owner",
  customer_id: "cus_owner",
  subscription_id: "sub_owner",
  created_at: new Date(now - 3600000).toISOString(),
};
const invoice = {
  id: "in_renew",
  billing_reason: "subscription_cycle",
  status: "draft",
  customer: "cus_owner",
  currency: "sek",
  parent: { subscription_details: { subscription: "sub_owner" } },
  created: now / 1000,
};
const item = {
  id: "ii_first",
  invoice: "in_renew",
  customer: "cus_owner",
  amount: 600,
  currency: "sek",
  metadata: { stayboost_sms_batch: "batch" },
  discountable: false,
  tax_rates: [{ id: "txr_vat" }],
};
const response = (data: unknown) => Response.json(data);
const admin = () => ({ rpc: vi.fn().mockResolvedValue({ data: true, error: null }) });
afterEach(() => vi.unstubAllGlobals());
describe("46elks charges only once for a confirmed message, including multipart", () => {
  it.each([
    ["created", null],
    ["sent", null],
    ["failed", false],
    ["delivered", true],
  ])("evaluates %s", async (status, expected) => {
    const send = vi
      .fn()
      .mockResolvedValue(response({ id: providerId, direction: "outgoing", status, parts: 4 }));
    expect(await checkSmsReceipt(receipt, "credentials", send, now)).toBe(expected);
    expect(send.mock.calls[0][0]).toBe("https://api.46elks.com/a1/sms/" + providerId);
  });
  it("never charges on a wrong or missing receipt and waives unresolved status after seven days", async () => {
    await expect(
      checkSmsReceipt(
        receipt,
        "credentials",
        vi
          .fn()
          .mockResolvedValue(
            response({ id: "different", status: "delivered", direction: "outgoing" }),
          ),
        now,
      ),
    ).rejects.toThrow("mismatch");
    await expect(
      checkSmsReceipt(
        receipt,
        "credentials",
        vi.fn().mockResolvedValue(new Response(null, { status: 500 })),
        now,
      ),
    ).rejects.toThrow("HTTP 500");
    expect(
      await checkSmsReceipt(
        receipt,
        "credentials",
        vi
          .fn()
          .mockResolvedValue(response({ id: providerId, status: "sent", direction: "outgoing" })),
        now + 8 * 86400000,
      ),
    ).toBe(false);
  });
});
describe("subscription invoice settlement", () => {
  it("paginates past unrelated invoices and reserves only an exact SEK cycle invoice", async () => {
    const client = admin();
    const fetcher = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("tax_rates"))
        return response({
          data: [
            {
              id: "txr_vat",
              active: true,
              percentage: 25,
              inclusive: false,
              country: "SE",
              metadata: { product: "stayboost", purpose: "saas_subscription" },
            },
          ],
        });
      if (!url.includes("starting_after"))
        return response({
          data: [{ ...invoice, id: "in_other", billing_reason: "manual" }],
          has_more: true,
        });
      return response({
        data: [
          {
            ...invoice,
            id: "in_old",
            parent: { subscription_details: { subscription: "sub_other" } },
          },
          invoice,
        ],
        has_more: false,
      });
    });
    vi.stubGlobal("fetch", fetcher);
    await prepareSmsBatch(client, "key", batch);
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledWith(
      "prepare_sms_invoice_batch",
      expect.objectContaining({
        p_invoice_id: "in_renew",
        p_subscription_id: "sub_owner",
        p_tax_rate: "txr_vat",
      }),
    );
  });
  it("posts the frozen aggregate with exclusive VAT and recovers a lost response without a second line", async () => {
    const client = admin();
    let created = false;
    let writes = 0;
    const fetcher = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith("/invoices/in_renew")) return response(invoice);
      if (init.method === "POST") {
        writes++;
        const b = new URLSearchParams(String(init.body));
        expect(b.get("amount")).toBe("600");
        expect(b.get("currency")).toBe("sek");
        expect(b.get("invoice")).toBe("in_renew");
        expect(b.get("tax_rates[0]")).toBe("txr_vat");
        expect(b.get("customer")).toBe("cus_owner");
        expect(new Headers(init.headers).get("Idempotency-Key")).toBe("stayboost-sms-batch");
        created = true;
        throw new Error("lost response");
      }
      if (!created) return response({ data: [], has_more: false });
      if (!url.includes("starting_after"))
        return response({ data: [{ id: "ii_other", metadata: {} }], has_more: true });
      return response({ data: [item], has_more: false });
    });
    vi.stubGlobal("fetch", fetcher);
    await expect(postSmsBatch(client, "key", batch, now)).rejects.toThrow("lost response");
    await postSmsBatch(client, "key", batch, now + 26 * 3600000);
    expect(writes).toBe(1);
    expect(client.rpc).toHaveBeenCalledWith("finish_sms_invoice_batch", {
      p_batch_id: "batch",
      p_state: "posted",
      p_item_id: "ii_first",
    });
  });
  it("requires an exact customer/subscription binding and a complete invoice item list", async () => {
    const client = admin();
    const fetcher = vi.fn().mockResolvedValueOnce(response({ ...invoice, customer: "cus_other" }));
    vi.stubGlobal("fetch", fetcher);
    await expect(postSmsBatch(client, "key", batch, now)).rejects.toThrow("binding");
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher
      .mockResolvedValueOnce(response(invoice))
      .mockResolvedValueOnce(response({ data: [], has_more: true }));
    await expect(postSmsBatch(client, "key", batch, now)).rejects.toThrow("cursor");
    expect(client.rpc).not.toHaveBeenCalled();
  });
  it.each([{ tax_rates: [] }, { tax_rates: ["txr_other"] }, { discountable: true }])(
    "flags an existing amount with changed invoice terms for review without posting again",
    async (changes) => {
      const client = admin();
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(response(invoice))
        .mockResolvedValueOnce(response({ data: [{ ...item, ...changes }], has_more: false }));
      vi.stubGlobal("fetch", fetcher);
      await expect(postSmsBatch(client, "key", batch, now)).rejects.toThrow(
        "sms_invoice_item_mismatch",
      );
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(client.rpc).toHaveBeenCalledWith("finish_sms_invoice_batch", {
        p_batch_id: batch.id,
        p_state: "review",
        p_item_id: null,
      });
    },
  );
  it("does not replay a 24h-old request and releases a proven missing item only after finalization", async () => {
    const client = admin();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(invoice))
      .mockResolvedValueOnce(response({ data: [], has_more: false }));
    vi.stubGlobal("fetch", fetcher);
    await postSmsBatch(client, "key", batch, now + 26 * 3600000);
    expect(client.rpc).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher
      .mockResolvedValueOnce(response({ ...invoice, status: "paid" }))
      .mockResolvedValueOnce(response({ data: [], has_more: false }));
    await postSmsBatch(client, "key", batch, now + 26 * 3600000);
    expect(client.rpc).toHaveBeenCalledWith("finish_sms_invoice_batch", {
      p_batch_id: "batch",
      p_state: "closed",
      p_item_id: null,
    });
  });
});

it("finishes each reserved receipt group before the cron time budget can defer more records", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  try {
    const receipts = Array.from({ length: 6 }, (_, index) => ({
      ...receipt,
      attempt_id: "attempt" + index,
      provider_id: "s" + index.toString(16).padStart(32, "0"),
    }));
    const rpc = vi.fn(async (name: string) => ({
      data: name === "due_sms_receipts" ? receipts : null,
      error: null,
    }));
    const transport = vi.fn(async (url: string) => {
      clock.mockReturnValue(now + 25000);
      return response({ id: url.split("/").at(-1), direction: "outgoing", status: "delivered" });
    });
    vi.stubGlobal("fetch", transport);
    await reconcileSmsUsage({ rpc }, (name) => (name.startsWith("ELKS_") ? "test" : undefined));
    expect(transport).toHaveBeenCalledTimes(6);
    expect(rpc.mock.calls.filter(([name]) => name === "due_sms_receipts")).toHaveLength(1);
    expect(rpc.mock.calls.filter(([name]) => name === "settle_sms_receipt")).toHaveLength(6);
  } finally {
    clock.mockRestore();
  }
});
