import { readFileSync } from "node:fs";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  stripeConfigForProperty,
  stripeConnectConfig,
} from "../../supabase/functions/_shared/stripe-config";
import {
  connectClientId,
  createConnectedAccount,
  createOnboardingLink,
  exchangeOAuthCode,
  oauthAuthorizeUrl,
  randomToken,
  retrieveConnectedAccount,
} from "../../supabase/functions/_shared/stripe-connect";
import { linkOutcome, readStripeConnectStatus } from "../components/app/StripeConnectCard";

type Row = Record<string, unknown>;
const OWNER = "owner-1";
const STRANGER = "owner-2";
const PLACE = "11111111-1111-4111-8111-111111111111";
const OTHER_PLACE = "22222222-2222-4222-8222-222222222222";
const ACCOUNT = "acct_Existing123";
const STATE = "a".repeat(64);

const ENV: Record<string, string | undefined> = {
  STRIPE_SECRET_KEY: "sk_test_platform",
  STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_connect",
  STRIPE_CONNECT_CLIENT_ID: "ca_Platform123",
  SUPABASE_URL: "https://dzicbkhtiafhsfizlxzw.supabase.co",
  SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  PUBLIC_APP_URL: "https://stayboost.se",
};

afterEach(() => vi.unstubAllGlobals());

/** A small in-memory stand-in for the Supabase client the functions use. */
function memoryDb(seed: Record<string, Row[]>, user: { id: string; email: string } | null) {
  const tables: Record<string, Row[]> = Object.fromEntries(
    Object.entries(seed).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]),
  );
  const client = {
    auth: { getUser: async () => ({ data: { user }, error: user ? null : { message: "no" } }) },
    from(table: string) {
      const rows = (tables[table] ??= []);
      const tests: Array<(row: Row) => boolean> = [];
      let operation: "select" | "update" | "insert" = "select";
      let values: Row = {};
      const execute = () => {
        if (operation === "insert") {
          if (table === "stripe_oauth_requests" && rows.some((row) => row.state === values.state))
            return { data: null, error: { code: "23505", message: "duplicate" } };
          if (table === "stripe_accounts") {
            if (
              rows.some(
                (row) =>
                  row.property_id === values.property_id ||
                  row.stripe_account_id === values.stripe_account_id,
              )
            )
              return { data: null, error: { code: "23505", message: "duplicate account" } };
            rows.push({ ...values });
            return { data: null, error: null };
          }
          rows.push({
            id: `request-${rows.length + 1}`,
            created_at: new Date().toISOString(),
            returned_at: null,
            finish_token: null,
            finished_at: null,
            ...values,
          });
          return { data: null, error: null };
        }
        const matches = rows.filter((row) => tests.every((test) => test(row)));
        if (operation === "update") matches.forEach((row) => Object.assign(row, values));
        return { data: matches[0] ? { ...matches[0] } : null, error: null };
      };
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => (tests.push((row) => row[key] === value), query),
        is: (key: string, value: unknown) => (
          tests.push((row) => (row[key] ?? null) === value),
          query
        ),
        gt: (key: string, value: string) => (
          tests.push((row) => String(row[key] ?? "") > value),
          query
        ),
        update: (patch: Row) => ((operation = "update"), (values = patch), query),
        insert: (row: Row) => ((operation = "insert"), (values = row), query),
        maybeSingle: async () => execute(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(execute()).then(resolve),
      };
      return query;
    },
  };
  return { client, tables };
}

function compile(path: string, bindings: Record<string, unknown>, env: Record<string, unknown>) {
  const source = readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(
    /import[\s\S]*?from\s+["'][^"']+["'];\s*/g,
    "",
  );
  const code = transpileModule(source, {
    compilerOptions: { target: ScriptTarget.ES2022 },
  }).outputText;
  let handler!: (request: Request) => Promise<Response>;
  new Function("Deno", ...Object.keys(bindings), code)(
    {
      serve: (fn: typeof handler) => (handler = fn),
      env: { get: (name: string) => env[name] },
    },
    ...Object.values(bindings),
  );
  return handler;
}

function callback(db: ReturnType<typeof memoryDb>, env = ENV) {
  return compile(
    "supabase/functions/stripe-connect-oauth/index.ts",
    { createClient: () => db.client, stripeConnectConfig, exchangeOAuthCode, randomToken },
    env,
  );
}

function connectFunction(db: ReturnType<typeof memoryDb>, env = ENV) {
  return compile(
    "supabase/functions/stripe-connect/index.ts",
    {
      createClient: () => db.client,
      stripeConfigForProperty,
      stripeConnectConfig,
      connectClientId,
      createConnectedAccount,
      createOnboardingLink,
      oauthAuthorizeUrl,
      randomToken,
      retrieveConnectedAccount,
    },
    env,
  );
}

const request = (patch: Row = {}) => ({
  id: "request-1",
  state: STATE,
  owner_id: OWNER,
  property_id: PLACE,
  created_at: new Date().toISOString(),
  returned_at: null,
  stripe_account_id: null,
  livemode: null,
  error: null,
  finish_token: null,
  finished_at: null,
  ...patch,
});

const tokenResponse = (patch: Row = {}) =>
  Response.json({
    stripe_user_id: ACCOUNT,
    livemode: false,
    scope: "read_write",
    token_type: "bearer",
    ...patch,
  });

const location = (response: Response) => new URL(response.headers.get("Location") ?? "");

describe("linking a Stripe account the owner already has", () => {
  it("sends the owner to Stripe's own approval page with a one-time state", () => {
    const url = new URL(
      oauthAuthorizeUrl({
        clientId: "ca_Platform123",
        state: STATE,
        redirectUri: "https://dzicbkhtiafhsfizlxzw.supabase.co/functions/v1/stripe-connect-oauth",
        email: "owner@example.test",
        businessName: "Glamping",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://connect.stripe.com/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "ca_Platform123",
      scope: "read_write",
      state: STATE,
      redirect_uri: "https://dzicbkhtiafhsfizlxzw.supabase.co/functions/v1/stripe-connect-oauth",
      "stripe_user[email]": "owner@example.test",
      "stripe_user[business_name]": "Glamping",
      "stripe_user[country]": "SE",
      "stripe_user[currency]": "sek",
    });
    expect(randomToken()).toMatch(/^[a-f0-9]{64}$/);
    expect(randomToken()).not.toBe(randomToken());
    expect(connectClientId(" ca_Platform123 ")).toBe("ca_Platform123");
    expect(connectClientId("pk_test_x")).toBeNull();
  });

  it("exchanges Stripe's code for the account once, with the platform key", async () => {
    const fetch = vi.fn(async () => tokenResponse());
    vi.stubGlobal("fetch", fetch);
    await expect(exchangeOAuthCode("sk_test_platform", "ac_Code123")).resolves.toEqual({
      stripeAccountId: ACCOUNT,
      livemode: false,
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://connect.stripe.com/oauth/token");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      grant_type: "authorization_code",
      code: "ac_Code123",
      client_secret: "sk_test_platform",
    });
    await expect(exchangeOAuthCode("sk_test_platform", "ac_x&code=y")).rejects.toThrow(
      "invalid_oauth_code",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => tokenResponse({ scope: "read_only" })),
    );
    await expect(exchangeOAuthCode("sk_test_platform", "ac_Code123")).rejects.toThrow(
      "Stripe-svar saknade konto",
    );
  });

  it("uses each state once and hands the browser a finish token", async () => {
    const db = memoryDb({ stripe_oauth_requests: [request()] }, null);
    const fetch = vi.fn(async () => tokenResponse());
    vi.stubGlobal("fetch", fetch);
    const handler = callback(db);
    const url = `https://example.test/stripe-connect-oauth?code=ac_Code123&scope=read_write&state=${STATE}`;
    const first = await handler(new Request(url));
    expect(first.status).toBe(303);
    const back = location(first);
    expect(back.origin + back.pathname).toBe("https://stayboost.se/app/installningar");
    const token = back.searchParams.get("stripe_link");
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(db.tables.stripe_oauth_requests[0]).toMatchObject({
      stripe_account_id: ACCOUNT,
      livemode: false,
      finish_token: token,
    });
    // Stripe cuts the link if a code is used twice, so the second visit never reaches Stripe.
    const second = await handler(new Request(url));
    expect(location(second).searchParams.get("stripe")).toBe("link_expired");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("goes back without asking Stripe when the owner says no or the state is wrong or old", async () => {
    const fetch = vi.fn(async () => tokenResponse());
    vi.stubGlobal("fetch", fetch);
    const cancelled = memoryDb({ stripe_oauth_requests: [request()] }, null);
    const answer = await callback(cancelled)(
      new Request(`https://example.test/x?error=access_denied&state=${STATE}`),
    );
    expect(location(answer).searchParams.get("stripe")).toBe("link_cancelled");
    expect(cancelled.tables.stripe_oauth_requests[0]).toMatchObject({ error: "access_denied" });
    const old = memoryDb(
      {
        stripe_oauth_requests: [
          request({ created_at: new Date(Date.now() - 20 * 60_000).toISOString() }),
        ],
      },
      null,
    );
    const late = await callback(old)(
      new Request(`https://example.test/x?code=ac_Code123&state=${STATE}`),
    );
    expect(location(late).searchParams.get("stripe")).toBe("link_expired");
    const forged = await callback(old)(
      new Request("https://example.test/x?code=ac_Code123&state=abc"),
    );
    expect(location(forged).searchParams.get("stripe")).toBe("link_failed");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses an account from the other mode", async () => {
    const db = memoryDb({ stripe_oauth_requests: [request()] }, null);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => tokenResponse({ livemode: true })),
    );
    const response = await callback(db)(
      new Request(`https://example.test/x?code=ac_Code123&state=${STATE}`),
    );
    expect(location(response).searchParams.get("stripe")).toBe("link_failed");
    expect(db.tables.stripe_oauth_requests[0]).toMatchObject({
      finish_token: null,
      error: "exchange_failed",
    });
  });
});

describe("saving the linked account", () => {
  const TOKEN = "b".repeat(64);
  const returned = (patch: Row = {}) =>
    request({
      returned_at: new Date().toISOString(),
      stripe_account_id: ACCOUNT,
      livemode: false,
      finish_token: TOKEN,
      ...patch,
    });
  const places = [
    { id: PLACE, owner_id: OWNER, name: "Glamping" },
    { id: OTHER_PLACE, owner_id: STRANGER, name: "Stugor" },
  ];
  const post = (body: Row) =>
    new Request("https://example.test/stripe-connect", {
      method: "POST",
      headers: { Authorization: "Bearer user" },
      body: JSON.stringify(body),
    });
  const stripeAccount = () =>
    vi.fn(async () =>
      Response.json({
        id: ACCOUNT,
        charges_enabled: true,
        details_submitted: true,
        payouts_enabled: true,
      }),
    );

  it("saves it for the owner who started, once", async () => {
    const db = memoryDb(
      { properties: places, stripe_oauth_requests: [returned()], stripe_accounts: [] },
      { id: OWNER, email: "owner@example.test" },
    );
    vi.stubGlobal("fetch", stripeAccount());
    const handler = connectFunction(db);
    const first = await handler(post({ action: "finish", token: TOKEN }));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      ok: true,
      account: {
        chargesEnabled: true,
        detailsSubmitted: true,
        payoutsEnabled: true,
        connectedVia: "oauth",
      },
    });
    expect(db.tables.stripe_accounts[0]).toMatchObject({
      property_id: PLACE,
      stripe_account_id: ACCOUNT,
      connected_via: "oauth",
      charges_enabled: true,
    });
    const again = await handler(post({ action: "finish", token: TOKEN }));
    expect(again.status).toBe(410);
  });

  it("never saves it for someone else who holds the token", async () => {
    const db = memoryDb(
      { properties: places, stripe_oauth_requests: [returned()], stripe_accounts: [] },
      { id: STRANGER, email: "stranger@example.test" },
    );
    vi.stubGlobal("fetch", stripeAccount());
    const response = await connectFunction(db)(post({ action: "finish", token: TOKEN }));
    expect(response.status).toBe(410);
    expect(db.tables.stripe_accounts).toEqual([]);
    expect(db.tables.stripe_oauth_requests[0].finished_at).toBeNull();
  });

  it("keeps one account to one place", async () => {
    const db = memoryDb(
      {
        properties: places,
        stripe_oauth_requests: [returned()],
        stripe_accounts: [
          { property_id: OTHER_PLACE, stripe_account_id: ACCOUNT, livemode: false },
        ],
      },
      { id: OWNER, email: "owner@example.test" },
    );
    vi.stubGlobal("fetch", stripeAccount());
    const response = await connectFunction(db)(post({ action: "finish", token: TOKEN }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "account_in_use" });
  });

  it("rejects a second link without changing the existing payment account", async () => {
    const existing = {
      property_id: PLACE,
      stripe_account_id: "acct_Existing123",
      livemode: false,
      charges_enabled: true,
      connected_via: "created",
    };
    const db = memoryDb(
      { properties: places, stripe_oauth_requests: [returned()], stripe_accounts: [existing] },
      { id: OWNER, email: "owner@example.test" },
    );
    vi.stubGlobal("fetch", stripeAccount());
    const handler = connectFunction(db);
    const start = await handler(post({ action: "link", propertyId: PLACE }));
    expect(start.status).toBe(409);
    expect(await start.json()).toEqual({ error: "property_already_connected" });
    const finish = await handler(post({ action: "finish", token: TOKEN }));
    expect(finish.status).toBe(409);
    expect(await finish.json()).toEqual({ error: "property_already_connected" });
    expect(db.tables.stripe_accounts).toEqual([existing]);
    expect(db.tables.stripe_oauth_requests).toHaveLength(1);
  });

  it("preserves an OAuth connection completed while new-account onboarding was in progress", async () => {
    const existing = {
      property_id: PLACE,
      stripe_account_id: "acct_Linked123",
      livemode: false,
      charges_enabled: true,
      connected_via: "oauth",
    };
    const db = memoryDb(
      { properties: places, stripe_oauth_requests: [], stripe_accounts: [] },
      { id: OWNER, email: "owner@example.test" },
    );
    const fetch = vi.fn(async () => {
      db.tables.stripe_accounts.push(existing);
      return Response.json({ id: ACCOUNT });
    });
    vi.stubGlobal("fetch", fetch);
    const result = await connectFunction(db)(post({ action: "onboard", propertyId: PLACE }));
    expect(result.status).toBe(409);
    expect(await result.json()).toEqual({ error: "property_already_connected" });
    expect(db.tables.stripe_accounts).toEqual([existing]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("starts a link only for the owner's own place, and only with a client id", async () => {
    const db = memoryDb(
      { properties: places, stripe_oauth_requests: [], stripe_accounts: [] },
      { id: OWNER, email: "owner@example.test" },
    );
    const handler = connectFunction(db);
    const started = await handler(post({ action: "link", propertyId: PLACE }));
    const url = new URL((await started.json()).url);
    const stored = db.tables.stripe_oauth_requests[0];
    expect(url.searchParams.get("state")).toBe(stored.state);
    expect(stored).toMatchObject({ owner_id: OWNER, property_id: PLACE });
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://dzicbkhtiafhsfizlxzw.supabase.co/functions/v1/stripe-connect-oauth",
    );
    expect((await handler(post({ action: "link", propertyId: OTHER_PLACE }))).status).toBe(404);
    const withoutClient = connectFunction(db, { ...ENV, STRIPE_CONNECT_CLIENT_ID: undefined });
    expect((await withoutClient(post({ action: "link", propertyId: PLACE }))).status).toBe(503);
    const status = await withoutClient(post({ action: "status", propertyId: PLACE }));
    expect(await status.json()).toMatchObject({ available: true, oauthAvailable: false });
  });

  it("sends an owner with a linked account to their own Stripe, not to onboarding", async () => {
    const db = memoryDb(
      {
        properties: places,
        stripe_accounts: [
          {
            property_id: PLACE,
            stripe_account_id: ACCOUNT,
            livemode: false,
            charges_enabled: false,
            details_submitted: false,
            payouts_enabled: false,
            connected_via: "oauth",
          },
        ],
      },
      { id: OWNER, email: "owner@example.test" },
    );
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const response = await connectFunction(db)(post({ action: "onboard", propertyId: PLACE }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "managed_in_stripe" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads what the settings card shows and what it says after Stripe", () => {
    expect(
      readStripeConnectStatus({
        available: true,
        oauthAvailable: true,
        legacy: false,
        account: {
          chargesEnabled: false,
          detailsSubmitted: false,
          payoutsEnabled: false,
          connectedVia: "oauth",
        },
      }),
    ).toMatchObject({ oauthAvailable: true, account: { connectedVia: "oauth" } });
    expect(readStripeConnectStatus({ available: true, account: {} })?.account?.connectedVia).toBe(
      "created",
    );
    expect(linkOutcome(null, true)).toBe("linked");
    expect(linkOutcome("account_in_use", false)).toBe("in_use");
    expect(linkOutcome("link_expired", false)).toBe("expired");
    expect(linkOutcome("database_unavailable", false)).toBe("failed");
  });
});
