import { randomUUID } from "node:crypto";

/**
 * Mobile money adapter boundary. Release 1 ships with a sandbox adapter: it returns a reference and the
 * payment stays pending until the provider calls /api/payments/callback (or staff confirm it).
 * Real MTN MoMo Collections and Airtel Money adapters plug in here once EDUCOM's licensing route
 * (Bank of Uganda PSP licence or a licensed partner's collection account) is settled — decision 14, still open.
 */
export interface CollectionProvider {
  requestToPay(input: { amount: number; currency: "UGX"; phone: string; reference: string }): Promise<{ providerRef: string }>;
}

export const sandboxProvider: CollectionProvider = {
  async requestToPay() {
    return { providerRef: `SBX-${randomUUID()}` };
  },
};

export function providerFor(method: "mtn_momo" | "airtel_money"): CollectionProvider {
  void method;
  return sandboxProvider;
}
