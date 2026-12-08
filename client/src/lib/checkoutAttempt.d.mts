export type CheckoutAttempt = { cart: string; requestId: string; expiresAt: number };
export function recoverCheckoutAttempt(
  cart: string,
  previous: CheckoutAttempt | null,
  options?: {storage?: Pick<Storage, "getItem" | "setItem">; cryptoImpl?: Crypto; now?: number},
): Promise<CheckoutAttempt>;
