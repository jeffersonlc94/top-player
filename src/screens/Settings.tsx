import { parseXMLTV } from "../epg/xmltv";
import { useState } from "react";
import { useStore } from "../app/store";
import { db } from "../database/db";
import type { Source } from "../models";
import { importSource } from "../providers";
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
export function SettingsScreen() {
  const { sources, settings, configure, refresh, load, busy, updateEpg } =
    useStore();
  const [form, setForm] = useState<Source | null>(null),
    [message, setMessage] = useState(""),
    [size, setSize] = useState("");
  const field = (key: keyof Source, value: unknown) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));
  const run = async (task: () => Promise<unknown>) => {
    try {
      await task();
      await load();
    } catch {
      setMessage(
        "Não foi possível concluir. Confira os dados e a conectividade.",
      );
    }
  };
  return (
    <>
      <header>
        <span className="eyebrow">SEU APLICATIVO, SUAS FONTES</span>
        <h1>Configurações</h1>
      </header>
      <section>
        <h2>Fontes de conteúdo</h2>
        <p>Adicione somente fontes às quais você tenha direito de acesso.</p>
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
            </div>
            <button onClick={() => setForm(s)}>Editar</button>
            <button disabled={busy} onClick={() => refresh(s)}>
              Atualizar
            </button>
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
                    await db.epg.where("sourceId").equals(s.id).delete();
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
                await db.sources.put(form);
                setForm(null);
                await refresh(form);
              });
            }}
          >
            <label>
              Nome
              <input
                required
                value={form.name}
                onChange={(e) => field("name", e.target.value)}
              />
            </label>
            <label>
              Tipo
              <select
                value={form.type}
                onChange={(e) => field("type", e.target.value)}
              >
                <option value="m3u">Playlist M3U</option>
                <option value="xtream">Servidor IPTV / Xtream</option>
                <option value="direct">Link direto / HLS</option>
              </select>
            </label>
            <label>
              URL
              <input
                required
                type="url"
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
                  Usuário
                  <input
                    autoComplete="off"
                    value={form.username || ""}
                    onChange={(e) => field("username", e.target.value)}
                  />
                </label>
                <label>
                  Senha
                  <input
                    type="password"
                    autoComplete="off"
                    value={form.password || ""}
                    onChange={(e) => field("password", e.target.value)}
                  />
                </label>
                <label>
                  URL XMLTV / EPG
                  <input
                    type="url"
                    value={form.epg || ""}
                    onChange={(e) => field("epg", e.target.value)}
                  />
                </label>
              </>
            )}
            <label>
              Classificação padrão
              <select
                value={form.kind}
                onChange={(e) => field("kind", e.target.value)}
              >
                <option value="live">TV ao vivo</option>
                <option value="movie">Filmes</option>
                <option value="series">Séries</option>
              </select>
            </label>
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
                checked={form.allowHttp}
                onChange={(e) => field("allowHttp", e.target.checked)}
              />{" "}
              Permitir HTTP: credenciais e conteúdo podem trafegar sem
              criptografia
            </label>
            <label>
              <input
                type="checkbox"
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
      <section>
        <h2>Player e aparência</h2>
        <div className="settings-grid">
          <label>
            Player
            <select
              value={settings.player}
              onChange={(e) =>
                configure({
                  ...settings,
                  player: e.target.value as "auto" | "html5",
                })
              }
            >
              <option value="auto">
                AVPlay na Samsung / HTML5 no navegador
              </option>
              <option value="html5">HTML5</option>
            </select>
          </label>
          {(["initialBuffer", "resumeBuffer"] as const).map((key) => (
            <label key={key}>
              {key === "initialBuffer"
                ? "Buffer inicial"
                : "Buffer de retomada"}
              <select
                value={settings[key]}
                onChange={(e) =>
                  configure({ ...settings, [key]: +e.target.value })
                }
              >
                {[0, 5, 10, 15, 20, 30].map((n) => (
                  <option key={n} value={n}>
                    {n ? `${n} segundos` : "Automático"}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Cor principal
            <input
              type="color"
              value={settings.accent}
              onChange={(e) =>
                configure({ ...settings, accent: e.target.value })
              }
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.retry}
              onChange={(e) =>
                configure({ ...settings, retry: e.target.checked })
              }
            />{" "}
            Reconectar até 3 vezes
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.restoreSection}
              onChange={(e) =>
                configure({ ...settings, restoreSection: e.target.checked })
              }
            />{" "}
            Abrir na última seção
          </label>
        </div>
        <p>
          O buffer depende do formato e da TV. Cache de catálogo não armazena
          vídeo.
        </p>
      </section>
      <section>
        <h2>Cache e EPG</h2>
        <button
          disabled={busy || !sources.some((s) => s.enabled && s.epg)}
          onClick={() => {
            const source = sources.find((s) => s.enabled && s.epg);
            if (source) void updateEpg(source);
          }}
        >
          Atualizar somente EPG
        </button>
        <label>
          Importar arquivo XMLTV (primeira fonte ativa)
          <input
            type="file"
            accept=".xml,.xmltv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              const source = sources.find((s) => s.enabled);
              if (!file || !source) {
                setMessage("Cadastre uma fonte ativa antes de importar EPG.");
                return;
              }
              void run(async () => {
                if (file.size > 64 * 1048576) throw Error();
                const rows = await parseXMLTV(await file.text(), source.id);
                await db.transaction("rw", db.epg, async () => {
                  await db.epg.where("sourceId").equals(source.id).delete();
                  await db.epg.bulkPut(rows);
                });
                setMessage(
                  `${rows.length} programas importados para ${source.name}`,
                );
              });
            }}
          />
        </label>
        <label>
          Limite de metadados (MB)
          <input
            type="number"
            min="10"
            max="500"
            value={settings.cacheMB}
            onChange={(e) =>
              configure({
                ...settings,
                cacheMB: Math.max(10, Math.min(500, +e.target.value)),
              })
            }
          />
        </label>
        <div className="actions">
          <button
            onClick={() =>
              run(async () => {
                const estimate = await navigator.storage?.estimate();
                const catalog = await db.catalog.toArray();
                const metadata =
                  catalog.reduce((sum, chunk) => sum + chunk.payload.size, 0) +
                  new Blob([
                    JSON.stringify(await db.media.toArray()),
                    JSON.stringify(await db.epg.toArray()),
                  ]).size;
                const images = await db.images.toArray();
                const imageBytes = images.reduce(
                  (sum, row) => sum + row.size,
                  0,
                );
                setSize(
                  `${(metadata / 1048576).toFixed(2)} MB de metadados; ${(imageBytes / 1048576).toFixed(2)} MB de imagens; armazenamento da origem: ${((estimate?.usage || 0) / 1048576).toFixed(2)} MB`,
                );
              })
            }
          >
            Estimar tamanho
          </button>
          <button onClick={() => run(() => db.epg.clear())}>Limpar EPG</button>
          <button
            onClick={() =>
              run(async () => {
                await db.images.clear();
              })
            }
          >
            Limpar imagens em cache
          </button>
          <button
            onClick={() =>
              run(async () => {
                const items = await db.media.toArray();
                await db.catalog.clear();
                await db.media.bulkDelete(
                  items
                    .filter((m) => !m.favorite && !m.lastWatched)
                    .map((m) => m.id),
                );
              })
            }
          >
            Limpar catálogo sem histórico
          </button>
        </div>
        <p>{size}</p>
      </section>
      <section>
        <h2>Rede e VPN</h2>
        <p>WireGuard deve estar configurado no servidor ou roteador externo.</p>
        <label>
          Gateway HTTPS
          <input
            type="url"
            value={settings.gatewayUrl}
            onChange={(e) =>
              configure({ ...settings, gatewayUrl: e.target.value })
            }
          />
        </label>
        <label>
          Token
          <input
            type="password"
            value={settings.gatewayToken}
            onChange={(e) =>
              configure({ ...settings, gatewayToken: e.target.value })
            }
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.gatewayEnabled}
            onChange={(e) =>
              configure({ ...settings, gatewayEnabled: e.target.checked })
            }
          />{" "}
          Usar gateway nas fontes selecionadas
        </label>
        <button
          onClick={() =>
            run(async () => {
              const u = new URL("/health", settings.gatewayUrl);
              if (u.protocol !== "https:") throw Error();
              const r = await fetch(u, {
                headers: { Authorization: `Bearer ${settings.gatewayToken}` },
                signal: AbortSignal.timeout(10000),
              });
              if (!r.ok) throw Error();
              const data = await r.json();
              setMessage(
                `Gateway acessível · VPN: ${data.vpn === "connected" ? "conectada" : data.vpn === "disconnected" ? "desconectada" : "estado não verificado"}`,
              );
            })
          }
        >
          Verificar estado real
        </button>
      </section>
      <section>
        <h2>Diagnóstico</h2>
        <p>
          TOP PLAYER 1.0.0 ·{" "}
          {(window as any).webapis?.avplay
            ? "Samsung AVPlay disponível"
            : "Navegador / HTML5"}
        </p>
        <p>{navigator.userAgent}</p>
        <p>
          Credenciais persistem no armazenamento local do dispositivo, sem
          criptografia própria. Não há registro de URLs ou senhas no
          diagnóstico.
        </p>
      </section>
      <p role="status">{message}</p>
    </>
  );
}
