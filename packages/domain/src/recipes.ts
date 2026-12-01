/**
 * Recipe graph: food item id → ids of prepared items its active recipe uses.
 * Raw materials are leaves and do not need to be in the graph.
 */
export type RecipeGraph = Readonly<Record<string, readonly string[]>>;

/**
 * FR-RCP-06: finds a circular recipe (an item that uses itself directly or through prepared items).
 * Returns the cycle as a path that starts and ends on the same item, or null.
 */
export const findRecipeCycle = (graph: RecipeGraph): string[] | null => {
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  const visit = (node: string): string[] | null => {
    const s = state.get(node);
    if (s === 'done') return null;
    if (s === 'visiting') return [...stack.slice(stack.indexOf(node)), node];

    state.set(node, 'visiting');
    stack.push(node);
    for (const next of graph[node] ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(node, 'done');
    return null;
  };

  for (const node of Object.keys(graph)) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return null;
};

/** Checks whether saving `itemId` with `preparedIngredientIds` would create a cycle. */
export const wouldCreateRecipeCycle = (
  graph: RecipeGraph,
  itemId: string,
  preparedIngredientIds: readonly string[],
): string[] | null => findRecipeCycle({ ...graph, [itemId]: preparedIngredientIds });
