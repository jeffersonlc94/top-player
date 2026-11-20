import { useMemo, useState } from "react";
import { useStore } from "../app/store";
import { parentalFolder, restrictedContent, useParentalAccess } from "../security/parental";

export function ParentalFolders({ onClose }: { onClose: () => void }) {
  const items = useStore((state) => state.items);
  const sources = useStore((state) => state.sources);
  const saved = useStore((state) => state.settings.parentalFolders);
  const [selected, setSelected] = useState(() => new Set(saved || items
    .filter((item) => (item.kind === "movie" || item.kind === "series") &&
      restrictedContent({ category: item.category, title: "" }))
    .map(parentalFolder)));
  const [kind, setKind] = useState<"movie" | "series">("movie");
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const folders = useMemo(() => {
    const enabled = new Map(sources.filter((source) => source.enabled).map((source) => [source.id, source]));
    const groups = new Map<string, { key: string; name: string; source: string }>();
    for (const item of items) {
      if (item.kind !== kind || item.episode || !enabled.has(item.sourceId)) continue;
      const key = parentalFolder(item);
      groups.set(key, { key, name: item.category, source: enabled.get(item.sourceId)!.name });
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR") || a.source.localeCompare(b.source));
  }, [items, sources, kind]);
  return <>
    <h2>Pastas bloqueadas</h2>
    <div className="actions">
      {(["movie", "series"] as const).map((type) => <button type="button" key={type}
        aria-pressed={kind === type} onClick={() => { setKind(type); setPage(0); }}>
        {type === "movie" ? "Filmes" : "Séries"}
      </button>)}
    </div>
    <div className="parental-folder-list">
      {folders.slice(page * 20, (page + 1) * 20).map((folder) => <label key={folder.key}>
        <input type="checkbox" checked={selected.has(folder.key)} onChange={(event) => {
          const checked = event.target.checked;
          setSelected((previous) => {
            const next = new Set(previous);
            if (checked) next.add(folder.key);
            else next.delete(folder.key);
            return next;
          });
        }} /> {folder.name} <small>· {folder.source}</small>
      </label>)}
      {!folders.length && <p>Nenhuma categoria disponível nesta seção.</p>}
    </div>
    <div className="actions">
      {folders.length > 20 && <>
        <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
        <button type="button" disabled={(page + 1) * 20 >= folders.length} onClick={() => setPage(page + 1)}>Próxima</button>
      </>}
      <button type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        try {
          await useStore.getState().configure({ parentalFolders: [...selected] });
          useParentalAccess.setState({ unlocked: false, folders: [] });
          onClose();
        } catch {
          setNotice("Não foi possível salvar as pastas. Tente novamente.");
        } finally { setBusy(false); }
      }}>Salvar pastas</button>
      <button type="button" onClick={onClose}>Cancelar</button>
    </div>
    <p role="status">{notice}</p>
  </>;
}
