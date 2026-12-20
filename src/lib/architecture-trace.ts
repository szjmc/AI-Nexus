type Component = { id: string; data: { kind: string } };
type Connection = { source: string; target: string };

// Trace one shortest directed path. A cycle cannot establish reachability by itself.
export function traceArchitecture(nodes: Component[], edges: Connection[], excluded?: string) {
  const available = nodes.filter(n => n.id !== excluded);
  const next = new Map(available.map(n => [n.id, [] as string[]]));
  const previous = new Map(available.map(n => [n.id, [] as string[]]));
  for (const { source, target } of edges) {
    if (!next.has(source) || !next.has(target)) continue;
    next.get(source)?.push(target);
    previous.get(target)?.push(source);
  }

  function visit(kind: string, graph: Map<string, string[]>) {
    const queue = available.filter(n => n.data.kind === kind).map(n => n.id);
    const parent = new Map<string, string | undefined>(queue.map(id => [id, undefined]));
    for (const id of queue) {
      for (const other of graph.get(id) ?? []) {
        if (parent.has(other)) continue;
        parent.set(other, id);
        queue.push(other);
      }
    }
    return parent;
  }

  const forward = visit("input", next);
  const backward = visit("output", previous);
  const path: string[] = [];
  let cursor = available.find(n => n.data.kind === "output" && forward.has(n.id))?.id;
  while (cursor !== undefined) {
    path.push(cursor);
    cursor = forward.get(cursor);
  }
  const disconnected = available.filter(n => !["input", "output"].includes(n.data.kind)
    && (!forward.has(n.id) || !backward.has(n.id))).map(n => n.id);
  return { path: path.reverse(), disconnected };
}
