import type { Media } from "../models";

// O array de itens é imutável: cada versão ganha seu índice uma única vez.
const indexes = new WeakMap<readonly Media[], Map<string, Media>>();

/** Busca por id em O(1) no catálogo, em vez de varrer dezenas de milhares de itens. */
export function itemById(items: readonly Media[], id: string): Media | undefined {
  let index = indexes.get(items);
  if (!index) {
    index = new Map();
    for (const item of items) index.set(item.id, item);
    indexes.set(items, index);
  }
  return index.get(id);
}

/** Troca um item mantendo a posição; reaproveita o índice anterior quando possível. */
export function replaceItem(items: readonly Media[], next: Media): Media[] {
  const result = items.map((item) => (item.id === next.id ? next : item));
  const previous = indexes.get(items);
  if (previous) {
    const index = new Map(previous);
    index.set(next.id, next);
    indexes.set(result, index);
  }
  return result;
}
