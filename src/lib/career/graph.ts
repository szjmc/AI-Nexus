/** Directed prerequisite edges: source must be learned before target. */
export type Dependency = { source: string; target: string };
export function analyzeDependencies(nodes: string[], edges: Dependency[], completed: Set<string>) {
  const unique = [...new Set(nodes)];
  const inPath = new Set(unique);
  const dependencies = new Map(unique.map(id => [id, new Set<string>()]));
  const outgoing = new Map(unique.map(id => [id, new Set<string>()]));
  for (const { source, target } of edges) {
    if (!inPath.has(target)) continue;
    dependencies.get(target)!.add(source);
    if (inPath.has(source)) outgoing.get(source)!.add(target);
  }
  const indegree = new Map(unique.map(id => [id, [...dependencies.get(id)!].filter(source => inPath.has(source)).length]));
  const queue = unique.filter(id => indegree.get(id) === 0);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!; order.push(id);
    for (const next of outgoing.get(id)!) {
      const count = indegree.get(next)! - 1; indegree.set(next, count);
      if (count === 0) queue.push(next);
    }
  }
  const cycleOrBlocked = unique.filter(id => !order.includes(id));
  const missing = Object.fromEntries(unique.map(id => [id, [...dependencies.get(id)!].filter(dep => !completed.has(dep))]));
  const available = order.filter(id => !completed.has(id) && missing[id].length === 0);
  return { order, cycleOrBlocked, missing, available };
}
