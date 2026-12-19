/**
 * Slate TypeScript SDK. Each method is a thin wrapper around one Slate API
 * route, with no logic of its own. Nothing here can confirm an offer for a
 * creator or book anyone: only the creator's confirm button and the manager
 * in Slate can do that.
 *
 *   const slate = new Slate({ apiKey: process.env.SLATE_API_KEY!, baseUrl: "http://localhost:3000" });
 *   const campaign = await slate.importCampaign({ crmDealId: "NL-2027-014" });
 *   const { best } = await slate.optimize(campaign.id);
 */
import type {
  BrandTeamView,
  CampaignView,
  ImportRequest,
  LineItem,
  LineupResponse,
  OfferView,
  ProcessReplyResponse,
  SaveOptionsResponse,
  WhatIfResponse,
} from "../src/contracts";

export type SlateOptions = {
  /** From POST /api/keys. Starts with "slk_". */
  apiKey: string;
  /** Where Slate runs. Default http://localhost:3000. */
  baseUrl?: string;
  /** Swap in a custom fetch, for tests or older runtimes. */
  fetch?: typeof fetch;
};

/** A Slate API error, with the shared error code ("stale_version", "over_cap", ...). */
export class SlateError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    /** The latest state, when the server sends it (for example on a stale version). */
    public latest?: unknown,
  ) {
    super(message);
    this.name = "SlateError";
  }
}

const newKey = () => `sdk-${crypto.randomUUID()}`;

export class Slate {
  private baseUrl: string;
  private fetchImpl: typeof fetch;

  constructor(private options: SlateOptions) {
    if (!options.apiKey?.startsWith("slk_")) throw new Error("Slate: apiKey must be a key from POST /api/keys (starts with slk_).");
    this.baseUrl = (options.baseUrl ?? "http://localhost:3000").replace(/\/$/, "");
    this.fetchImpl = options.fetch ?? fetch;
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.options.apiKey}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string }; latest?: unknown } | null;
    if (!res.ok) throw new SlateError(res.status, data?.error?.code ?? "unknown", data?.error?.message ?? `HTTP ${res.status}`, data?.latest);
    return data as T;
  }

  /** Brings a deal from the CRM into Slate. Importing the same deal again returns the same campaign. */
  importCampaign(input: ImportRequest): Promise<CampaignView> {
    return this.call("POST", "/api/campaigns/import", input);
  }

  /** Who to invite (with backups), the best lineup under the cap, standby and any gap. */
  optimize(campaignId: string): Promise<LineupResponse> {
    return this.call("POST", `/api/campaigns/${encodeURIComponent(campaignId)}/lineup`);
  }

  /**
   * Sends a creator's reply that reached your inbox. Slate reads and checks it
   * like any reply and puts anything unclear in front of the manager. It can
   * never confirm or book. Pass your own eventKey to make retries safe.
   */
  processReply(input: { campaignId: string; creatorId: string; text: string; channel?: "text" | "email" | "voice"; eventKey?: string }): Promise<ProcessReplyResponse> {
    return this.call("POST", "/api/replies", { channel: "email", ...input, eventKey: input.eventKey ?? newKey() });
  }

  /** Tries one creator at a different fee. Saves and sends nothing. */
  whatIf(campaignId: string, input: { creatorId: string; feeCents: number }): Promise<WhatIfResponse> {
    return this.call("POST", `/api/campaigns/${encodeURIComponent(campaignId)}/what-if`, input);
  }

  /** Ways to save the deal when a spot is open, with new totals and whose yes each needs. */
  saveOptions(campaignId: string): Promise<SaveOptionsResponse> {
    return this.call("GET", `/api/campaigns/${encodeURIComponent(campaignId)}/save-options`);
  }

  /** The creator team's view: slots, offers and statuses, money, review items. */
  status(campaignId: string): Promise<CampaignView> {
    return this.call("GET", `/api/campaigns/${encodeURIComponent(campaignId)}`);
  }

  /** The brand team's view: one total, changes, risks, what's waiting on the brand. No private fields. */
  brandTeam(campaignId: string): Promise<BrandTeamView> {
    return this.call("GET", `/api/campaigns/${encodeURIComponent(campaignId)}/brand-team`);
  }

  /** Drafts an offer. Nothing is sent until the manager approves it. */
  createOffer(input: { campaignId: string; creatorId: string; slotId: string; kind?: "firm" | "interest_check"; lineItems?: LineItem[] }): Promise<OfferView> {
    return this.call("POST", "/api/offers", { kind: "firm", ...input });
  }

  /**
   * Sends a draft. Call this only from the manager's own approval in your
   * software. Returns the creator's private link once.
   */
  approveOffer(offerId: string, input: { expectedVersion: number; message?: string; eventKey?: string }): Promise<{ offer: OfferView; link: string }> {
    return this.call("POST", `/api/offers/${encodeURIComponent(offerId)}/approve`, { ...input, eventKey: input.eventKey ?? newKey() });
  }

  /**
   * Demo only: starts a fresh demo session and makes a key for it. A real
   * agency gets keys from its Slate settings.
   */
  static async createDemoKey(baseUrl = "http://localhost:3000", fetchImpl: typeof fetch = fetch): Promise<{ apiKey: string; sessionId: string }> {
    const base = baseUrl.replace(/\/$/, "");
    const reset = await fetchImpl(`${base}/api/session/reset`, { method: "POST" });
    if (!reset.ok) throw new SlateError(reset.status, "reset_failed", "Could not start a demo session. Is Slate running?");
    const cookie = (reset.headers.get("set-cookie") ?? "").split(";")[0];
    const res = await fetchImpl(`${base}/api/keys`, { method: "POST", headers: { cookie } });
    const data = (await res.json()) as { apiKey: string; sessionId: string; error?: { code: string; message: string } };
    if (!res.ok) throw new SlateError(res.status, data.error?.code ?? "unknown", data.error?.message ?? "Could not make a key.");
    return { apiKey: data.apiKey, sessionId: data.sessionId };
  }
}
