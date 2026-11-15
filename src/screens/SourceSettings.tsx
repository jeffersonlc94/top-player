import { TVSelect } from "../components/TVSelect";
import { classify } from "../models/catalog";
import { ImportFile } from "../components/ImportFile";
import { useState } from "react";
import { useStore } from "../app/store";
import { db } from "../database/db";
import type { Source } from "../models";
import { importSource } from "../providers";
import { sourceExpiration, supportsMetadata } from "../services/metadata";
import { isTizenTv } from "../performance/tasks";
const sameAccount = (a: Source, b: Source) =>
  a.type === b.type && a.url === b.url && a.username === b.username && a.password === b.password;
const fresh = (): Source => ({
  id: crypto.randomUUID(),
  name: "",
  type: "m3u",
  url: "",
  enabled: true,
  kind: "live",
  allowHttp: false,
  interval: 24,
});
export function SourceSettings() {
  const largeTvCatalog = useStore((state) => isTizenTv() && state.items.length > 30000);
  const { sources, settings, configure, refresh, load, busy, updateEpg } =
    useStore();
  const [form, setForm] = useState<Source | null>(null),
    [message, setMessage] = useState(""),
    [reportId, setReportId] = useState(""),
    [checkingExpiration, setCheckingExpiration] = useState("");
  const saved = sources.find((s) => s.id === form?.id);
  const report = sources.find((s) => s.id === reportId)?.importReport;
  const field = (key: keyof Source, value: unknown) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));
  const run = async (task: () => Promise<unknown>, reload = true) => {
    try {
      await task();
      if (reload) await load();
    } catch {
      setMessage(
        "Não foi possível concluir. Confira os dados e a conectividade.",
      );
    }
  };
  const checkExpiration = async (source: Source) => {
    setCheckingExpiration(source.id);
    setMessage("");
    try {
      const expiresAt = await sourceExpiration(source);
      await db.transaction("rw", db.sources, async () => {
        const current = await db.sources.get(source.id);
        if (current && sameAccount(current, source) && current.updated === source.updated)
          await db.sources.update(source.id, { expiresAt });
      });
      useStore.setState({ sources: await db.sources.toArray() });
    } catch {
      setMessage("Não foi possível consultar o vencimento. Tente novamente.");
    } finally {
      setCheckingExpiration("");
    }
  };
  return (
    <>
      <header>
        <span className="eyebrow">SEU APLICATIVO, SUAS FONTES</span>
        <h1>Listas IPTV</h1>
      </header>
      <section>
        <h2>Fontes de conteúdo</h2>
        {largeTvCatalog && <p>Para atualizar esta biblioteca grande na TV, use Atualizar na fonte desejada.</p>}
        <p>Adicione somente fontes às quais você tenha direito de acesso.</p>
        {busy && (
          <button onClick={() => useStore.getState().cancelImport()}>
            Cancelar importação
          </button>
        )}
        <button onClick={() => setForm(fresh())}>+ Adicionar fonte</button>
        {sources.map((s) => (
          <div className="source" key={s.id}>
            <div>
              <strong>{s.name}</strong>
              <p>
                {s.type.toUpperCase()} · {s.enabled ? "Ativa" : "Desativada"} ·{" "}
                {s.updated
                  ? new Date(s.updated).toLocaleString("pt-BR")
                  : "Ainda não importada"}
              </p>
              {s.type !== "direct" && <p>
                {s.expiresAt === null ? "Sem vencimento"
                  : typeof s.expiresAt === "number" ?
                    `${s.expiresAt < Date.now() ? "Venceu em" : "Vence em"} ${new Date(s.expiresAt).toLocaleDateString("pt-BR")}`
                    : "Vencimento não informado"}
              </p>}
            </div>
            <button onClick={() => setForm(s)}>Editar</button>
            {s.importReport && (
              <button onClick={() => setReportId(s.id)}>
                Diagnóstico da importação
              </button>
            )}
            <button disabled={busy} onClick={() => refresh(s)}>
              Atualizar
            </button>
            {supportsMetadata(s) && <button disabled={busy || !!checkingExpiration}
              onClick={() => void checkExpiration(s)}>
              {checkingExpiration === s.id ? "Consultando vencimento…" : "Consultar vencimento"}
            </button>}
            <button
              onClick={() =>
                run(async () => {
                  await db.sources.update(s.id, { enabled: !s.enabled });
                })
              }
            >
              {s.enabled ? "Desativar" : "Ativar"}
            </button>
            <button
              onClick={() => {
                if (confirm("Excluir fonte e catálogo?"))
                  void run(async () => {
                    await db.sources.delete(s.id);
                    await db.catalog.where("sourceId").equals(s.id).delete();
                    await db.media.where("sourceId").equals(s.id).delete();
                    const { clearEpg } = await import("../epg/refresh");
                    await clearEpg(s.id);
                  });
              }}
            >
              Excluir
            </button>
          </div>
        ))}
      </section>
      {form && (
        <section className="editor">
          <h2>
            {sources.some((s) => s.id === form.id)
              ? "Editar fonte"
              : "Nova fonte"}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const automatic = {
                  ...form,
                  expiresAt: saved && sameAccount(saved, form) ? saved.expiresAt : undefined,
                  kind: classify(
                    form.name,
                    form.category || "",
                    form.url,
                    "live",
                  ),
                };
                await db.sources.put(automatic);
                setForm(null);
                await refresh(automatic);
              }, false);
            }}
          >
            <label>
              Tipo
              <TVSelect
                value={form.type}
                onChange={(e) => field("type", e.target.value)}
              >
                <option value="m3u">Playlist M3U</option>
                <option value="xtream">Xtream Codes</option>
                <option value="direct">Link direto / HLS</option>
              </TVSelect>
            </label>
            <div className={form.type === "xtream" ? "source-credentials" : undefined}>
            <label>
              Nome da lista
              <input required value={form.name} onChange={(e) => field("name", e.target.value)} />
            </label>
            <label>
              {form.type === "xtream" ? "URL do servidor + porta" : "URL"}
              <input
                required
                type="url"
                placeholder={form.type === "xtream" ? "http://servidor:8080" : undefined}
                value={form.url}
                onChange={(e) => field("url", e.target.value)}
              />
            </label>
            {form.type === "direct" && (
              <>
                <label>
                  Imagem opcional
                  <input
                    type="url"
                    value={form.image || ""}
                    onChange={(e) => field("image", e.target.value)}
                  />
                </label>
                <label>
                  Categoria
                  <input
                    value={form.category || ""}
                    onChange={(e) => field("category", e.target.value)}
                  />
                </label>
                <label>
                  Descrição
                  <input
                    value={form.description || ""}
                    onChange={(e) => field("description", e.target.value)}
                  />
                </label>
              </>
            )}
            {form.type !== "direct" && (
              <>
                <label>
                  {form.type === "xtream" ? "Nome de usuário" : "Usuário"}
                  <input
                    autoComplete="off"
                    required={form.type === "xtream"}
                    value={form.username || ""}
                    onChange={(e) => field("username", e.target.value)}
                  />
                </label>
                <label>
                  Senha
                  <input
                    type="password"
                    autoComplete="off"
                    required={form.type === "xtream"}
                    value={form.password || ""}
                    onChange={(e) => field("password", e.target.value)}
                  />
                </label>
              </>
            )}
            </div>
            <fieldset>
              <legend>EPG desta lista</legend>
              <label>
                URL XMLTV / EPG
                <input type="url" value={form.epg || ""}
                  onChange={(e) => field("epg", e.target.value)} />
              </label>
              {saved && (
                <>
                  <div className="actions">
                    <button type="button" disabled={busy || !saved.epg || form.epg !== saved.epg}
                      onClick={() => updateEpg(saved)}>Atualizar somente EPG</button>
                    <button type="button" disabled={busy} onClick={() => void run(async () => {
                      const { clearEpg } = await import("../epg/refresh");
                      await clearEpg(saved.id);
                      useStore.setState({ epg: await db.epg.limit(4000).toArray() });
                      setMessage("Programação da lista limpa.");
                    }, false)}>Limpar programação</button>
                  </div>
                  <ImportFile key={saved.id} label="Importar arquivo XMLTV" accept=".xml,.xmltv"
                    maxBytes={64 * 1048576} onImport={async (file) => {
                      const { importEpg } = await import("../epg/refresh");
                      const count = await importEpg(saved, new Response(file));
                      useStore.setState({ epg: await db.epg.limit(4000).toArray() });
                      setMessage(`${count} programas importados`);
                    }} />
                  <label>
                    Ajuste de horário (todas as listas)
                    <TVSelect value={settings.epgShift}
                      onChange={(e) => configure({ epgShift: +e.target.value })}>
                      {Array.from({ length: 49 }, (_, i) => (i - 24) * 30).map((minutes) => (
                        <option key={minutes} value={minutes}>
                          {minutes === 0 ? "Sem ajuste" : `${minutes > 0 ? "+" : ""}${minutes / 60} h`}
                        </option>
                      ))}
                    </TVSelect>
                  </label>
                </>
              )}
            </fieldset>

            <label>
              Atualização (horas; 0 = manual)
              <input
                type="number"
                min="0"
                max="168"
                value={form.interval}
                onChange={(e) => field("interval", +e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={form.allowHttp}
                onChange={(e) => field("allowHttp", e.target.checked)}
              />{" "}
              Permitir HTTP: credenciais e conteúdo podem trafegar sem
              criptografia
            </label>
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={form.gateway || false}
                onChange={(e) => field("gateway", e.target.checked)}
              />{" "}
              Exigir gateway para reprodução desta fonte
            </label>
            <div className="actions">
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    const items = await importSource(form);
                    setMessage(`Conexão válida: ${items.length} itens`);
                  })
                }
              >
                Testar conexão
              </button>
              <button>Salvar e importar</button>
              <button type="button" onClick={() => setForm(null)}>
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}
      {report && (
        <div
          className="modal-backdrop"
          onKeyDown={(e) => {
            if (e.key === "Escape" || e.keyCode === 10009) {
              e.preventDefault();
              e.stopPropagation();
              setReportId("");
            }
          }}
        >
          <article
            className="modal import-diagnostic"
            role="dialog"
            aria-label="Diagnóstico da importação"
          >
            <button autoFocus onClick={() => setReportId("")}>
              Voltar às fontes
            </button>
            <h2>Diagnóstico da importação</h2>
            <p>
              Fonte {report.protocol.toUpperCase()} ·{" "}
              {report.input.toLocaleString("pt-BR")} entradas recebidas
            </p>
            <table>
              <thead>
                <tr>
                  <th>Conteúdo</th>
                  <th>Importados</th>
                  <th>Salvos</th>
                  <th>Categorias</th>
                </tr>
              </thead>
              <tbody>
                {(
                  ["live", "movie", "series", "episodes", "unknown"] as const
                ).map((kind) => (
                  <tr key={kind}>
                    <td>
                      {
                        {
                          live: "TV ao Vivo",
                          movie: "Filmes",
                          series: "Séries",
                          episodes: "Episódios",
                          unknown: "Não identificados",
                        }[kind]
                      }
                    </td>
                    <td>{report.counts[kind].toLocaleString("pt-BR")}</td>
                    <td>
                      {report.stored?.[kind]?.toLocaleString("pt-BR") ?? "—"}
                    </td>
                    <td>
                      {kind === "episodes"
                        ? "—"
                        : report.categories[kind].toLocaleString("pt-BR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              {report.invalid} entradas inválidas · {report.duplicates} entradas
              repetidas
            </p>
            {!!report.counts.unknown && (
              <p>
                Conteúdos sem evidência suficiente ficam em Pesquisar → Não
                identificados, preservados sem misturar as três seções.
              </p>
            )}
            {report.unknown.map((m, i) => (
              <p key={i}>
                {m.title} · {m.reason}
              </p>
            ))}
            {!!report.warnings.length && (
              <p>Ocorrências: {report.warnings.join(", ")}</p>
            )}
          </article>
        </div>
      )}
      <p role="status">{message}</p>
    </>
  );
}
