import type { Edge } from './graph';

// Signed distances from the street centreline for forward and reverse traffic.
// Remove the parking strip and bike lane before dividing up the motor lanes.
export function motorLanes(e: Edge) {
  const spare = e.wl + e.wr - e.lanes * 3 - (e.bike ? 1.7 : 0) - (e.rail === 1 && e.lanes < 3 ? 3 : 0);
  const pr = spare >= 1.9 && !e.bridge ? 2.2 : 0, pl = spare >= 3.8 && !e.bridge ? 2.2 : 0;
  let R = e.wr - pr - (e.bike ? 1.65 : 0) - (pr ? 0 : .35);
  let L = -e.wl + pl + (e.bike && !e.oneway ? 1.65 : 0) + (pl ? 0 : .35);
  if (R-L < (e.oneway ? 2.6 : 5.2)) { R = e.wr-pr; L = -e.wl+pl; }
  let nb = e.oneway ? 0 : Math.max(1,e.lanes >> 1), nf = Math.max(1,e.lanes-nb);
  const divider = !e.oneway && nf !== nb && Math.min(R,-L)>2.5
    ? Math.min(Math.max(L+(R-L)*nb/(nf+nb),L*.5),R*.5) : 0;
  const start = e.oneway ? L : divider;
  while (nf>1 && (R-start)/nf < 2.75) nf--;
  while (nb>1 && (divider-L)/nb < 2.75) nb--;
  return { L, R, start, divider, nf, nb };
}
