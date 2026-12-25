// Connection events invalidate only the local checkout readiness witness.
// Browser online is a hint, never authorization, settlement, or a cached offer.
export function createCheckoutConnectivity(initialOnline) {
  let current = Object.freeze({epoch: 0, online: initialOnline === true});
  return {
    snapshot: () => current,
    transition(online) {
      current = Object.freeze({epoch: current.epoch + 1, online: online === true});
      return current;
    },
    isCurrent(snapshot, onlineHint) {
      return snapshot === current && current.online && onlineHint === true;
    },
  };
}
