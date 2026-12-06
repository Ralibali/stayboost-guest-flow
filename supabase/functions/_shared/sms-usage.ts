import { ensureSwedishVatRate } from "./saas-stripe.ts";

type Admin = {
  rpc(name: string, params?: Record<string, unknown>): PromiseLike<{ data: any; error: unknown }>;
};
type Account = { owner_id: string; customer_id: string; subscription_id: string };
type Receipt = { attempt_id: string; provider_id: string; dispatched_at: string };
type Batch = Account & {
  id: string;
  invoice_id: string;
  quantity: number;
  tax_rate: string;
  created_at: string;
};
type Invoice = {
  id: string;
  customer: string;
  subscription?: string;
  parent?: { subscription_details?: { subscription?: string } };
  status: string;
  billing_reason: string;
  currency: string;
  created: number;
};
type Item = {
  id: string;
  invoice: string;
  customer: string;
  amount: number;
  currency: string;
  discountable: boolean;
  tax_rates: Array<string | { id: string }>;
  metadata?: Record<string, string>;
};

async function rpc<T>(admin: Admin, name: string, params?: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(name, params);
  if (error) throw new Error(`SMS billing: ${name}`);
  return data as T;
}

export async function checkSmsReceipt(
  row: Receipt,
  auth: string,
  transport: typeof fetch = fetch,
  now = Date.now(),
) {
  if (!/^s[0-9a-f]{32}$/.test(row.provider_id)) throw new Error("invalid_sms_receipt_id");
  const response = await transport(`https://api.46elks.com/a1/sms/${row.provider_id}`, {
    headers: { Authorization: `Basic ${auth}` },
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`SMS receipt HTTP ${response.status}`);
  const result = await response.json();
  if (result?.id !== row.provider_id || result.direction !== "outgoing")
    throw new Error("sms_receipt_mismatch");
  if (result.status === "delivered") return true;
  if (result.status === "failed") return false;
  if (!["created", "sent"].includes(result.status)) throw new Error("unknown_sms_receipt_state");
  // A carrier may never provide final confirmation. No fee for an unconfirmed SMS.
  return now - Date.parse(row.dispatched_at) > 7 * 86400000 ? false : null;
}

async function stripe<T>(
  key: string,
  path: string,
  body?: URLSearchParams,
  idempotency?: string,
): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idempotency) headers["Idempotency-Key"] = idempotency;
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers,
    body: body?.toString(),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`SMS invoice HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function* stripeRows<T extends { id: string }>(
  key: string,
  path: string,
  params: URLSearchParams,
) {
  params.set("limit", "100");
  const seen = new Set<string>();
  while (true) {
    const page = await stripe<{ data: T[]; has_more: boolean }>(key, `${path}?${params}`);
    if (!Array.isArray(page?.data) || typeof page.has_more !== "boolean")
      throw new Error("invalid_sms_invoice_list");
    for (const item of page.data) yield item;
    if (!page.has_more) return;
    const cursor = page.data.at(-1)?.id;
    if (!cursor || seen.has(cursor)) throw new Error("invalid_sms_invoice_cursor");
    seen.add(cursor);
    params.set("starting_after", cursor);
  }
}

function isRenewal(inv: Invoice, account: Account) {
  return (
    inv.customer === account.customer_id &&
    (inv.parent?.subscription_details?.subscription ?? inv.subscription) ===
      account.subscription_id &&
    inv.currency === "sek" &&
    inv.billing_reason === "subscription_cycle"
  );
}

export async function prepareSmsBatch(admin: Admin, key: string, account: Account) {
  const params = new URLSearchParams({
    customer: account.customer_id,
    subscription: account.subscription_id,
    status: "draft",
  });
  for await (const invoice of stripeRows<Invoice>(key, "invoices", params)) {
    if (
      invoice.status !== "draft" ||
      !isRenewal(invoice, account) ||
      !Number.isSafeInteger(invoice.created)
    )
      continue;
    const taxRate = await ensureSwedishVatRate(key);
    await rpc(admin, "prepare_sms_invoice_batch", {
      p_owner_id: account.owner_id,
      p_customer_id: account.customer_id,
      p_subscription_id: account.subscription_id,
      p_invoice_id: invoice.id,
      p_invoice_created: new Date(invoice.created * 1000).toISOString(),
      p_tax_rate: taxRate,
    });
  }
}

export async function postSmsBatch(admin: Admin, key: string, batch: Batch, now = Date.now()) {
  const complete = async (state: "posted" | "closed" | "review", itemId?: string) => {
    const saved = await rpc<boolean>(admin, "finish_sms_invoice_batch", {
      p_batch_id: batch.id,
      p_state: state,
      p_item_id: itemId ?? null,
    });
    if (!saved) throw new Error("sms_invoice_state_changed");
  };
  const invoice = await stripe<Invoice>(key, `invoices/${encodeURIComponent(batch.invoice_id)}`);
  if (invoice.id !== batch.invoice_id || !isRenewal(invoice, batch))
    throw new Error("sms_invoice_binding_mismatch");
  const matches: Item[] = [];
  for await (const item of stripeRows<Item>(
    key,
    "invoiceitems",
    new URLSearchParams({ invoice: batch.invoice_id }),
  )) {
    if (item.metadata?.stayboost_sms_batch === batch.id) matches.push(item);
  }
  const validate = (item: Item) =>
    Boolean(
      item.id?.startsWith("ii_") &&
      item.invoice === batch.invoice_id &&
      item.customer === batch.customer_id &&
      item.currency === "sek" &&
      item.amount === batch.quantity * 200 &&
      item.discountable === false &&
      Array.isArray(item.tax_rates) &&
      item.tax_rates.length === 1 &&
      (typeof item.tax_rates[0] === "string" ? item.tax_rates[0] : item.tax_rates[0]?.id) ===
        batch.tax_rate &&
      item.metadata?.stayboost_sms_batch === batch.id,
    );
  if (matches.length) {
    if (matches.length !== 1 || !validate(matches[0])) {
      await complete("review");
      throw new Error("sms_invoice_item_mismatch");
    }
    await complete("posted", matches[0].id);
    return;
  }
  // Once finalized, this specific invoice can never accept a late Stripe request. A full
  // item listing after reading the final status is therefore sufficient to release the rows.
  if (["open", "paid", "uncollectible", "void"].includes(invoice.status)) {
    await complete("closed");
    return;
  }
  if (invoice.status !== "draft") throw new Error("unknown_sms_invoice_state");
  // Stripe's idempotency retention is 24h. After that point reconcile only;
  // a delayed/ambiguous previous request must never result in a second charge.
  if (Date.parse(batch.created_at) + 23 * 3600000 <= now) return;
  const params = new URLSearchParams({
    customer: batch.customer_id,
    invoice: batch.invoice_id,
    subscription: batch.subscription_id,
    currency: "sek",
    amount: String(batch.quantity * 200),
    discountable: "false",
    "tax_rates[0]": batch.tax_rate,
    description: `${batch.quantity} SMS à 2 kr exkl. moms`,
    "metadata[stayboost_sms_batch]": batch.id,
  });
  const item = await stripe<Item>(key, "invoiceitems", params, `stayboost-sms-${batch.id}`);
  if (!validate(item)) {
    await complete("review");
    throw new Error("sms_invoice_item_mismatch");
  }
  await complete("posted", item.id);
}

/** The existing five-minute cron drives receipts and invoices without sending any new SMS. */
export async function reconcileSmsUsage(admin: Admin, env: (name: string) => string | undefined) {
  const key = env("STRIPE_SECRET_KEY"),
    user = env("ELKS_API_USER"),
    password = env("ELKS_API_PASSWORD");
  let failures = 0;
  const work = async <T>(
    load: () => Promise<T[]>,
    operation: (row: T) => Promise<void>,
    maxGroups: number,
    budgetMs: number,
  ) => {
    const deadline = Date.now() + budgetMs;
    // The RPC reserves at most one concurrent group. Every reserved row is
    // processed, even when a slow response uses up the remaining time budget.
    for (let group = 0; group < maxGroups && Date.now() < deadline; group++) {
      const rows = await load();
      if (!rows.length) break;
      const outcomes = await Promise.allSettled(rows.map(operation));
      failures += outcomes.filter((outcome) => outcome.status === "rejected").length;
    }
  };
  const receipts = async () => {
    if (!user || !password) return;
    const auth = btoa(`${user}:${password}`);
    await work(
      () => rpc<Receipt[]>(admin, "due_sms_receipts"),
      async (row) => {
        const delivered = await checkSmsReceipt(row, auth);
        if (delivered !== null)
          await rpc(admin, "settle_sms_receipt", {
            p_attempt_id: row.attempt_id,
            p_provider_id: row.provider_id,
            p_delivered: delivered,
          });
      },
      16,
      20000,
    );
  };
  const invoices = async () => {
    if (!key) return;
    await work(
      () => rpc<Account[]>(admin, "due_sms_invoice_accounts"),
      async (a) => prepareSmsBatch(admin, key, a),
      3,
      8000,
    );
    await work(
      () => rpc<Batch[]>(admin, "due_sms_invoice_batches"),
      async (b) => postSmsBatch(admin, key, b),
      4,
      15000,
    );
  };
  // Independent budgets keep a backlog of carrier receipts from starving a short-lived draft invoice.
  const outcomes = await Promise.allSettled([receipts(), invoices()]);
  if (outcomes.some((result) => result.status === "rejected")) failures++;
  if (failures)
    throw new Error(`SMS receipt or invoice reconciliation failed for ${failures} requests`);
  return { checked: true };
}
