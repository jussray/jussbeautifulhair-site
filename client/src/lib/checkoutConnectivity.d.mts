export type CheckoutConnection = Readonly<{epoch: number; online: boolean}>;
export function createCheckoutConnectivity(initialOnline: boolean): {
  snapshot(): CheckoutConnection;
  transition(online: boolean): CheckoutConnection;
  isCurrent(snapshot: CheckoutConnection, onlineHint: boolean): boolean;
};
