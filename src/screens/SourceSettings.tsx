import { TVSelect } from "../components/TVSelect";
import { classify } from "../models/catalog";
import { ImportFile } from "../components/ImportFile";
import { useEffect, useRef, useState } from "react";
import { useStore } from "../app/store";
import { db } from "../database/db";
import { sourceConfiguration } from "../security/configuration";
import type { Source } from "../models";
import { testConnection } from "../providers/testConnection";
import { refreshSourceExpirations } from "../services/sourceExpiration";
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
    [testing, setTesting] = useState(false),
    [checkingExpiration, setCheckingExpiration] = useState("");
  const saved = sources.find((s) => s.id === form?.id);
  const testAbort = useRef<AbortController | null>(null);
  const editor = useRef<HTMLElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const updateDialog = useRef<HTMLDialogElement>(null);
  const updateTrigger = useRef<HTMLButtonElement>(null);
  const [pendingUpdate, setPendingUpdate] = useState<Source | null>(null);
  useEffect(() => {
    if (form && message) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [message]);
  useEffect(() => () => testAbort.current?.abort(), []);
  useEffect(() => {
    if (form) requestAnimationFrame(() => editor.current?.querySelector<HTMLElement>("button,input")?.focus());
  }, [form?.id]);
  useEffect(() => { void refreshSourceExpirations().catch(() => {}); }, []);
  useEffect(() => {
    if (!form) return;
    const back = (event: Event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      testAbort.current?.abort();
      setForm(null);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(".settings-content .source button")?.focus());
    };
    document.addEventListener("top-player:back", back, true);
    return () => document.removeEventListener("top-player:back", back, true);
  }, [!!form]);
  const openForm = (source: Source) => {
    testAbort.current?.abort();
    setTesting(false);
    setMessage("");
    setForm({ ...source });
  };
  const field = (key: keyof Source, value: unknown) => {
    testAbort.current?.abort();
    setTesting(false);
    setMessage("");
    setForm((f) => (f ? { ...f, [key]: value } : f));
  };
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
          await db.sources.update(source.id, {
            ...(expiresAt === undefined ? {} : { expiresAt }),
            expirationCheckedAt: Date.now(),
          });
      });
      useStore.setState({ sources: await db.sources.toArray() });
      if (expiresAt === undefined) setMessage("O provedor não informou a data de vencimento.");
    } catch {
      setMessage("Não foi possível consultar o vencimento. Tente novamente.");
    } finally {
      setCheckingExpiration("");
    }
  };
  return (
    <>
      <header>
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
        <button onClick={() => openForm(fresh())}>+ Adicionar fonte</button>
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
              {typeof s.expiresAt === "number" && s.expiresAt - Date.now() <= 7 * 86400000 &&
                <p role="status" className="source-warning">{s.expiresAt < Date.now()
                  ? "Lista vencida. Consulte o provedor para renovar."
                  : "Sua lista vence nos próximos 7 dias. Consulte o provedor para renovar."}</p>}
              {s.type !== "direct" && <p>
                {s.expiresAt === null ? "Sem vencimento"
                  : typeof s.expiresAt === "number" ?
                    `${s.expiresAt < Date.now() ? "Venceu em" : "Vence em"} ${new Date(s.expiresAt).toLocaleDateString("pt-BR")}`
                    : "Vencimento não informado"}
              </p>}
            </div>
            <button onClick={() => openForm(s)}>Editar</button>
            <button disabled={busy} onClick={(event) => {
              updateTrigger.current = event.currentTarget;
              setPendingUpdate(s);
              updateDialog.current?.showModal();
            }}>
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
        <section ref={editor} className="editor">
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
                  ...sourceConfiguration(form),
                  expiresAt: saved && sameAccount(saved, form) ? saved.expiresAt : undefined,
                  expirationCheckedAt: saved && sameAccount(saved, form) ? saved.expirationCheckedAt : undefined,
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
            <p>Escolha M3U para uma URL de lista, Xtream Codes para servidor, usuário e senha, ou link direto para um vídeo.</p>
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
                    Ajuste de horário do guia (todas as listas)
                    <TVSelect value={settings.epgShift}
                      onChange={(e) => configure({ epgShift: +e.target.value })}>
                      {Array.from({ length: 49 }, (_, i) => (i - 24) * 30).map((minutes) => (
                        <option key={minutes} value={minutes}>
                          {minutes === 0 ? "Sem ajuste" : `${minutes > 0 ? "+" : ""}${minutes / 60} h`}
                        </option>
                      ))}
                    </TVSelect>
                  </label>
                  <p>Desloca os horários exibidos no guia de todas as listas. Use quando a programação estiver adiantada ou atrasada em relação à hora da TV.</p>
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
            <p ref={feedback} className="connection-feedback" role="status" aria-live="polite" aria-atomic="true">{message}</p>
            <div className="actions">
              <button
                type="button"
                disabled={testing || busy}
                onClick={async () => {
                  testAbort.current?.abort();
                  const controller = new AbortController();
                  testAbort.current = controller;
                  setTesting(true);
                  setMessage("Testando conexão…");
                  try {
                    setMessage("Conexão OK. " + await testConnection(form, controller.signal));
                  } catch (error) {
                    if (!controller.signal.aborted)
                      setMessage("Falha na conexão. " + (error instanceof Error ? error.message : "Não foi possível conectar ao servidor."));
                  } finally {
                    if (testAbort.current === controller) setTesting(false);
                  }
                }}
              >
                {testing ? "Testando conexão…" : "Testar conexão"}
              </button>
              <button disabled={busy || testing}>Salvar e importar</button>
              <button type="button" onClick={() => { testAbort.current?.abort(); setForm(null); }}>
                Cancelar
              </button>
            </div>
          </form>
        </section>
      )}
      {!form && <p role="status">{message}</p>}
      <dialog ref={updateDialog} className="modal source-update-dialog" aria-labelledby="source-update-title"
        onClose={() => { setPendingUpdate(null); updateTrigger.current?.focus(); }}>
        <h2 id="source-update-title">Atualizar lista IPTV?</h2>
        <p>A atualização de {pendingUpdate?.name || "sua lista"} pode demorar alguns minutos.</p>
        <p>Durante a atualização, aguarde na tela de carregamento. O aplicativo será recarregado ao concluir.</p>
        <div className="actions">
          <button type="button" autoFocus onClick={() => {
            const source = pendingUpdate;
            updateDialog.current?.close();
            if (source) void refresh(source);
          }}>Atualizar agora</button>
          <button type="button" onClick={() => updateDialog.current?.close()}>Cancelar</button>
        </div>
      </dialog>
    </>
  );
}
