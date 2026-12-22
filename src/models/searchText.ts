const folded = new Map<string, string>();
/** Texto para comparação: sem acento, sem maiúscula e com pontuação tratada como espaço. */
export function searchText(value: string): string {
  const cached = folded.get(value);
  if (cached !== undefined) return cached;
  const text = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (folded.size > 60000) folded.clear();
  folded.set(value, text);
  return text;
}
/** Cria o filtro uma vez por busca. "homem aranha" e "homemaranha" encontram "Homem-Aranha". */
export function titleMatcher(query: string): (title: string) => boolean {
  const term = searchText(query);
  if (!term) return () => true;
  const compact = term.replace(/ /g, "");
  return (title) => {
    const text = searchText(title);
    return text.includes(term) || (compact.length > 3 && text.replace(/ /g, "").includes(compact));
  };
}
