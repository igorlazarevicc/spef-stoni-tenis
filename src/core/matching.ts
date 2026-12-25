/**
 * Najveće uparivanje u grafu (Edmondsov "blossom" algoritam).
 * Koristi se samo u formatu "svi igraju", kada obično nasumično izvlačenje
 * ne nađe parove bez ponavljanja. Vraća partnera svakog čvora ili -1.
 */
export function maxMatching(n: number, adj: number[][]): number[] {
  const match = new Array<number>(n).fill(-1);
  const parent = new Array<number>(n).fill(-1);
  const base = new Array<number>(n).fill(0);
  let used: boolean[] = [];
  let blossom: boolean[] = [];

  const lca = (a: number, b: number): number => {
    const seen = new Array<boolean>(n).fill(false);
    for (;;) {
      a = base[a];
      seen[a] = true;
      if (match[a] === -1) break;
      a = parent[match[a]];
    }
    for (;;) {
      b = base[b];
      if (seen[b]) return b;
      b = parent[match[b]];
    }
  };

  const markPath = (v: number, b: number, child: number) => {
    while (base[v] !== b) {
      blossom[base[v]] = blossom[base[match[v]]] = true;
      parent[v] = child;
      child = match[v];
      v = parent[match[v]];
    }
  };

  const findPath = (root: number): number => {
    used = new Array(n).fill(false);
    parent.fill(-1);
    for (let i = 0; i < n; i++) base[i] = i;
    used[root] = true;
    const queue = [root];
    for (let head = 0; head < queue.length; head++) {
      const v = queue[head];
      for (const to of adj[v]) {
        if (base[v] === base[to] || match[v] === to) continue;
        if (to === root || (match[to] !== -1 && parent[match[to]] !== -1)) {
          const b = lca(v, to);
          blossom = new Array(n).fill(false);
          markPath(v, b, to);
          markPath(to, b, v);
          for (let i = 0; i < n; i++) {
            if (!blossom[base[i]]) continue;
            base[i] = b;
            if (!used[i]) {
              used[i] = true;
              queue.push(i);
            }
          }
        } else if (parent[to] === -1) {
          parent[to] = v;
          if (match[to] === -1) return to;
          used[match[to]] = true;
          queue.push(match[to]);
        }
      }
    }
    return -1;
  };

  for (let i = 0; i < n; i++) {
    if (match[i] !== -1) continue;
    let v = findPath(i);
    while (v !== -1) {
      const pv = parent[v];
      const next = match[pv];
      match[v] = pv;
      match[pv] = v;
      v = next;
    }
  }
  return match;
}
