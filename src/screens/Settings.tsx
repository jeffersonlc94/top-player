import { TVSelect } from "../components/TVSelect";
import thirdPartyLicense from "../../licenses/Rusty24h-Tizen-IPTV-Player-MIT.txt?raw";
import { performanceSummary } from "../performance/tasks";
import { lazy, Suspense, useEffect, useRef, useMemo, useState } from "react";
import { useStore } from "../app/store";
import { db } from "../database/db";
import { SourceSettings } from "./SourceSettings";
import { ColorPicker } from "../components/ColorPicker";
import { ImportFile } from "../components/ImportFile";
import { importVpnProfile, localVpnProfile } from "../vpn/localProfile";
import { Subtitle } from "../components/Subtitle";
import { deviceIdentity } from "../services/device";
import { formatsFor, formatLabels } from "../player/formats";
import type { StreamFormat } from "../models";
const TvNetworkPairing = lazy(() =>
  import("../components/TvNetworkPairing").then((module) => ({
    default: module.TvNetworkPairing,
  })),
);
const tabs = [
  "Geral",
  "Aparência",
  "Player",
  "Legendas",
  "Listas IPTV",
  "EPG",
  "VPN",
  "Dispositivo",
  "Armazenamento",
  "TMDB",
  "Sobre",
];
export function SettingsScreen({
  initialTab = "Geral",
  tmdbStatus = "",
}: { initialTab?: string; tmdbStatus?: string } = {}) {
  const {
    settings,
    sources,
    items,
    configure,
    load,
    updateEpg,
    busy,
    vpnProfile,
  } = useStore();
  const [tab, setTab] = useState<string | null>(
      initialTab === "Geral" ? null : initialTab,
    ),
    [notice, setNotice] = useState(""),
    [estimate, setEstimate] = useState(""),
    [epgSource, setEpgSource] = useState("");
  const identity = useMemo(deviceIdentity, []);
  const [allowedFormats, setAllowedFormats] = useState(
    new Set<StreamFormat>(["auto"]),
  );
  const licenseDialog = useRef<HTMLDialogElement>(null);
  const [localProfile, setLocalProfile] = useState<Awaited<ReturnType<typeof localVpnProfile>>>(null);
  const profile = localProfile || vpnProfile;
  const licenseTrigger = useRef<HTMLButtonElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    requestAnimationFrame(() =>
      screen.current
        ?.querySelector<HTMLElement>(".settings-tabs button")
        ?.focus(),
    );
  }, []);
  useEffect(() => {
    if (tab !== "VPN") return;
    let active = true;
    void localVpnProfile().then((value) => { if (active) setLocalProfile(value); })
      .catch(() => { if (active) setNotice("Não foi possível abrir o perfil WireGuard salvo."); });
    return () => { active = false; };
  }, [tab]);
  useEffect(() => {
    const back = (e: Event) => {
      const dialog = screen.current?.querySelector<HTMLDialogElement>("dialog[open]");
      if (dialog) {
        e.preventDefault();
        dialog.close();
        return;
      }
      if (!tab) return;
      e.preventDefault();
      const name = tab;
      setTab(null);
      requestAnimationFrame(() =>
        [
          ...(screen.current?.querySelectorAll<HTMLButtonElement>(
            ".settings-tabs button",
          ) || []),
        ]
          .find((b) => b.textContent === name)
          ?.focus(),
      );
    };
    document.addEventListener("top-player:back", back);
    return () => document.removeEventListener("top-player:back", back);
  }, [tab]);
  useEffect(() => {
    if (tab !== "Player") return;
    let stopped = false;
    const run = async () => {
      const formats = new Set<StreamFormat>(["auto"]);
      for (let start = 0; start < items.length; start += 1000) {
        if (stopped) return;
        for (const item of items.slice(start, start + 1000))
          for (const format of formatsFor(item)) formats.add(format);
        await new Promise((r) => setTimeout(r, 0));
      }
      if (!stopped) setAllowedFormats(formats);
    };
    void run();
    return () => {
      stopped = true;
    };
  }, [items, tab]);
  const save = (patch: Partial<typeof settings>) =>
    configure({ ...useStore.getState().settings, ...patch });
  const subtitle = (patch: Partial<typeof settings.subtitles>) =>
    save({
      subtitles: { ...useStore.getState().settings.subtitles, ...patch },
    });
  const run = async (task: () => Promise<void>) => {
    try {
      await task();
      useStore.setState({
        sources: await db.sources.toArray(),
        epg: await db.epg.limit(4000).toArray(),
      });
    } catch {
      setNotice("Não foi possível concluir. Verifique os dados e a conexão.");
    }
  };
  const selectedSource = sources.find((s) => s.id === epgSource) || sources[0];
  return (
    <div ref={screen} className="settings-screen">
      <header>
        <span className="eyebrow">DO SEU JEITO</span>
        <h1>Configurações</h1>
      </header>
      <div className="settings-layout">
        <nav className="settings-tabs" aria-label="Abas de configurações">
          {tabs.map((name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => {
                setTab(name);
                setNotice("");
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        <div className="settings-content">
          {!tab && (
            <section className="settings-welcome">
              <h2>Escolha uma opção</h2>
              <p>
                Use as setas para navegar e OK para abrir. Voltar fecha primeiro
                a opção aberta.
              </p>
            </section>
          )}
          {tab === "Geral" && (
            <section>
              <h2>Preferências gerais</h2>
              <label>
                Alternar destaques da Home
                <TVSelect
                  aria-label="Intervalo dos destaques"
                  value={settings.homeHighlightsSeconds}
                  onChange={(e) =>
                    save({ homeHighlightsSeconds: +e.target.value })
                  }
                >
                  {[0, 10, 20, 30, 60, 120].map((n) => (
                    <option key={n} value={n}>
                      {n ? `${n} segundos` : "Desativado"}
                    </option>
                  ))}
                </TVSelect>
              </label>
              <p>Português brasileiro · Interface para tela grande</p>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.restoreSection}
                  onChange={(e) => save({ restoreSection: e.target.checked })}
                />{" "}
                Abrir na última seção visitada
              </label>
            </section>
          )}
          {tab === "Aparência" && (
            <section>
              <h2>Aparência</h2>
              <div className="actions">
                <button
                  aria-pressed={settings.theme === "black"}
                  onClick={() => save({ theme: "black" })}
                >
                  Preto
                </button>
                <button
                  aria-pressed={settings.theme === "graphite"}
                  onClick={() => save({ theme: "graphite" })}
                >
                  Grafite
                </button>
              </div>
              <ColorPicker
                label="Cor principal"
                value={settings.accent}
                onChange={(accent) => save({ accent })}
              />
            </section>
          )}
          {tab === "Player" && (
            <section>
              <h2>Reprodução</h2>
              {(["audioLanguage", "subtitleLanguage"] as const).map((key) => (
                <label key={key}>
                  {key === "audioLanguage"
                    ? "Idioma preferido do áudio"
                    : "Idioma preferido das legendas"}
                  <TVSelect
                    aria-label={
                      key === "audioLanguage"
                        ? "Idioma preferido do áudio"
                        : "Idioma preferido das legendas"
                    }
                    value={settings[key]}
                    onChange={(e) => save({ [key]: e.target.value })}
                  >
                    {[
                      ["", "Usar padrão do conteúdo"],
                      ["pt-BR", "Português (Brasil)"],
                      ["pt-PT", "Português (Portugal)"],
                      ["pt", "Português"],
                      ["en", "Inglês"],
                      ["es", "Espanhol"],
                      ["fr", "Francês"],
                      ["ja", "Japonês"],
                    ].map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </TVSelect>
                </label>
              ))}

              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.probeLanguages}
                  onChange={(e) => save({ probeLanguages: e.target.checked })}
                />{" "}
                Identificar idiomas pelo painel local
              </label>
              <p>
                Consulta metadados do arquivo no computador quando o AVPlay não
                informa o idioma. Desative para usar somente as informações do
                player.
              </p>
              <label>
                Player
                <TVSelect
                  value={settings.player}
                  onChange={(e) =>
                    save({ player: e.target.value as "auto" | "html5" })
                  }
                >
                  <option value="auto">
                    Automático · Samsung AVPlay na TV
                  </option>
                  <option value="html5">
                    HTML5 · formatos nativos do navegador
                  </option>
                </TVSelect>
              </label>
              <label>
                Formato preferido
                <TVSelect
                  value={settings.streamFormat}
                  onChange={(e) =>
                    save({ streamFormat: e.target.value as StreamFormat })
                  }
                >
                  {(["auto", "ts", "hls", "mp4", "dash"] as StreamFormat[]).map(
                    (format) => (
                      <option
                        key={format}
                        value={format}
                        disabled={!allowedFormats.has(format)}
                      >
                        {formatLabels[format]}
                        {format === "auto" ? " (recomendado)" : ""}
                        {!allowedFormats.has(format)
                          ? " · não fornecido pelo catálogo"
                          : ""}
                      </option>
                    ),
                  )}
                </TVSelect>
              </label>
              <p>
                A preferência só usa URLs efetivamente fornecidas pela fonte. O
                app não converte vídeos nem troca extensões de links.
              </p>
              {(["initialBuffer", "resumeBuffer"] as const).map((key) => (
                <div className="buffer-field" key={key}>
                  <span>
                    {key === "initialBuffer"
                      ? "Buffer inicial"
                      : "Buffer de retomada"}
                  </span>
                  <div className="actions">
                    <button
                      aria-label={`Diminuir ${key}`}
                      onClick={() =>
                        save({
                          [key]: settings[key] <= 5 ? 0 : settings[key] - 1,
                        })
                      }
                    >
                      −
                    </button>
                    <output>
                      {settings[key]
                        ? `${settings[key]} segundos`
                        : "Automático"}
                    </output>
                    <button
                      aria-label={`Aumentar ${key}`}
                      onClick={() =>
                        save({
                          [key]:
                            settings[key] === 0
                              ? 5
                              : Math.min(30, settings[key] + 1),
                        })
                      }
                    >
                      ＋
                    </button>
                  </div>
                </div>
              ))}
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.retry}
                  onChange={(e) => save({ retry: e.target.checked })}
                />{" "}
                Reconexão automática com até 3 tentativas
              </label>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.autoNext}
                  onChange={(e) => save({ autoNext: e.target.checked })}
                />{" "}
                Reproduzir próximo episódio automaticamente
              </label>
            </section>
          )}
          {tab === "Legendas" && (
            <section>
              <h2>Suas legendas</h2>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.subtitles.enabled}
                  onChange={(e) => subtitle({ enabled: e.target.checked })}
                />{" "}
                Exibir legendas disponíveis no conteúdo
              </label>
              <ColorPicker
                label="Cor da legenda"
                value={settings.subtitles.color}
                onChange={(color) => subtitle({ color })}
              />
              <label>
                Tamanho da fonte
                <div className="actions">
                  <button
                    onClick={() =>
                      subtitle({
                        size: Math.max(24, settings.subtitles.size - 2),
                      })
                    }
                  >
                    −
                  </button>
                  <output>{settings.subtitles.size} px</output>
                  <button
                    onClick={() =>
                      subtitle({
                        size: Math.min(72, settings.subtitles.size + 2),
                      })
                    }
                  >
                    ＋
                  </button>
                </div>
              </label>
              <label>
                Fonte
                <TVSelect
                  aria-label="Fonte"
                  value={settings.subtitles.font}
                  onChange={(e) =>
                    subtitle({
                      font: e.target.value as typeof settings.subtitles.font,
                    })
                  }
                >
                  {["Arial", "Verdana", "Georgia", "monospace"].map((font) => (
                    <option key={font}>{font}</option>
                  ))}
                </TVSelect>
              </label>
              <ColorPicker
                label="Fundo da legenda"
                value={settings.subtitles.background}
                onChange={(background) => subtitle({ background })}
              />
              <label>
                Opacidade do fundo
                <TVSelect
                  value={settings.subtitles.opacity}
                  onChange={(e) => subtitle({ opacity: +e.target.value })}
                >
                  {[0, 0.25, 0.5, 0.55, 0.75, 1].map((n) => (
                    <option key={n} value={n}>
                      {Math.round(n * 100)}%
                    </option>
                  ))}
                </TVSelect>
              </label>
              <label>
                Posição
                <TVSelect
                  aria-label="Posição"
                  value={settings.subtitles.position}
                  onChange={(e) =>
                    subtitle({
                      position: e.target.value as "bottom" | "middle" | "top",
                    })
                  }
                >
                  <option value="bottom">Inferior</option>
                  <option value="middle">Centro</option>
                  <option value="top">Superior</option>
                </TVSelect>
              </label>
              {(["bold", "outline", "shadow"] as const).map((key) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={settings.subtitles[key]}
                    onChange={(e) => subtitle({ [key]: e.target.checked })}
                  />{" "}
                  {key === "bold"
                    ? "Negrito"
                    : key === "outline"
                      ? "Contorno"
                      : "Sombra"}
                </label>
              ))}
              <div
                className="subtitle-preview"
                tabIndex={0}
                role="img"
                aria-label="Prévia da legenda"
              >
                <small>Prévia da legenda</small>
                <Subtitle
                  text="Assim suas legendas aparecerão."
                  style={{ ...settings.subtitles, enabled: true }}
                  preview
                />
              </div>
              <p>
                A faixa precisa ser disponibilizada pelo vídeo. Fontes usam
                alternativas do sistema quando necessário.
              </p>
            </section>
          )}
          {tab === "Listas IPTV" && <SourceSettings />}
          {tab === "EPG" && (
            <section>
              <h2>Guia de programação</h2>
              <label>
                Ajuste de horário do EPG
                <TVSelect
                  aria-label="Ajuste de horário do EPG"
                  value={settings.epgShift}
                  onChange={(e) => save({ epgShift: +e.target.value })}
                >
                  {Array.from({ length: 49 }, (_, i) => (i - 24) * 30).map(
                    (minutes) => (
                      <option key={minutes} value={minutes}>
                        {minutes === 0
                          ? "Sem ajuste (fuso do XMLTV)"
                          : `${minutes > 0 ? "+" : ""}${minutes / 60} h`}
                      </option>
                    ),
                  )}
                </TVSelect>
              </label>
              <label>
                Fonte
                <TVSelect
                  value={selectedSource?.id || ""}
                  onChange={(e) => setEpgSource(e.target.value)}
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </TVSelect>
              </label>
              {selectedSource ? (
                <form
                  key={selectedSource.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    const source = {
                      ...selectedSource,
                      epg: String(data.get("epg") || ""),
                    };
                    void run(async () => {
                      await db.sources.put(source);
                      setNotice("EPG salvo.");
                    });
                  }}
                >
                  <label>
                    URL XMLTV / EPG
                    <input
                      name="epg"
                      type="url"
                      defaultValue={selectedSource.epg || ""}
                    />
                  </label>
                  <div className="actions">
                    <button>Salvar EPG</button>
                    <button
                      type="button"
                      disabled={busy || !selectedSource.epg}
                      onClick={() => updateEpg(selectedSource)}
                    >
                      Atualizar somente EPG
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        run(async () => {
                          const { clearEpg } = await import("../epg/refresh");
                          await clearEpg(selectedSource.id);
                        })
                      }
                    >
                      Limpar EPG desta fonte
                    </button>
                  </div>
                  <ImportFile label="Importar arquivo XMLTV" accept=".xml,.xmltv"
                    maxBytes={64 * 1048576} onImport={async (file) => {
                      const { importEpg } = await import("../epg/refresh");
                      const count = await importEpg(selectedSource, new Response(file));
                      useStore.setState({ epg: await db.epg.limit(4000).toArray() });
                      setNotice(`${count} programas importados`);
                    }}
                  />
                </form>
              ) : (
                <p>Adicione uma fonte primeiro.</p>
              )}
              <p>
                A associação manual está disponível nos detalhes do canal. Os
                horários seguem o fuso do dispositivo.
              </p>
            </section>
          )}
          {tab === "VPN" && (
            <section>
              <h2>Rede e WireGuard</h2>
              <p>
                A conexão VPN é estabelecida no roteador ou gateway externo. A
                TV não cria um túnel WireGuard de sistema.
              </p>
              <label>
                Gateway HTTPS
                <input
                  type="url"
                  value={settings.gatewayUrl}
                  onChange={(e) => save({ gatewayUrl: e.target.value })}
                />
              </label>
              <label>
                Token do gateway
                <input
                  type="password"
                  value={settings.gatewayToken}
                  onChange={(e) => save({ gatewayToken: e.target.value })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.gatewayEnabled}
                  onChange={(e) => save({ gatewayEnabled: e.target.checked })}
                />{" "}
                Usar gateway nas fontes selecionadas
              </label>
              <button
                onClick={() =>
                  run(async () => {
                    const url = new URL("/health", settings.gatewayUrl);
                    if (url.protocol !== "https:") throw Error();
                    const r = await fetch(url, {
                      headers: {
                        Authorization: `Bearer ${settings.gatewayToken}`,
                      },
                      signal: AbortSignal.timeout(10000),
                    });
                    if (!r.ok) throw Error();
                    const result = await r.json();
                    setNotice(
                      `Gateway acessível · WireGuard: ${result.vpn === "connected" ? "peer com handshake recente" : result.vpn === "disconnected" ? "desconectado" : "não verificado"}`,
                    );
                  })
                }
              >
                Verificar conexão real
              </button>
              <h3>Perfil WireGuard</h3>
              {profile && (
                <p>
                  Perfil importado: {profile.name} ·{" "}
                  {profile.addresses.join(", ")} ·{" "}
                  {profile.peers
                    .map((p) => p.endpoint)
                    .filter(Boolean)
                    .join(", ")}
                  <br />
                  Chave privada oculta. Consulte a conexão real no gateway.
                </p>
              )}
              <ImportFile label="Importar perfil WireGuard (.conf)" accept=".conf"
                maxBytes={65536} onImport={async (file) => {
                  setLocalProfile(await importVpnProfile(await file.text(), file.name));
                  setNotice("Perfil WireGuard salvo na TV.");
                }}
              />
              <p>Para ativar o túnel, use um gateway com controle WireGuard habilitado.</p>
              <p>
                Quando a fonte exige gateway, o app não muda silenciosamente
                para conexão direta.
              </p>
            </section>
          )}
          {tab === "Dispositivo" && (
            <section className="device-section">
              <h2>Seu dispositivo</h2>
              <div className="device-columns">
                <Suspense fallback={<p>Preparando acesso pela TV…</p>}>
                  <TvNetworkPairing />
                </Suspense>
                <div className="device-management">
                  <dl className="device-info">
                    <dt>IP da TV</dt>
                    <dd>{identity.ip || "Indisponível neste ambiente"}</dd>
                    <dt>Endereço MAC</dt>
                    <dd>
                      {identity.mac || "Não disponibilizado pelo sistema"}
                    </dd>
                    <dt>Identificador</dt>
                    <dd>{identity.id}</dd>
                    <dt>Device Key</dt>
                    <dd>{identity.pin}</dd>
                  </dl>
                  <p>
                    O QR Code aponta para o endereço desta TV na rede local. O
                    computador não participa da conexão.
                  </p>
                </div>
              </div>
            </section>
          )}
          {tab === "Armazenamento" && (
            <section>
              <h2>Armazenamento e cache</h2>
              <button onClick={() => setNotice(JSON.stringify(performanceSummary()))}>
                Diagnóstico de carregamento
              </button>
              <p>
                As capas são buscadas diretamente pela TV e guardadas em tamanho
                reduzido. Ao entrar em Filmes ou Séries, as próximas capas da
                navegação são antecipadas automaticamente. O cache não depende
                de computador nem do painel.
              </p>
              <p>
                O catálogo é compactado. A capacidade de armazenamento depende
                da quota que o sistema concede à TV.
              </p>
              <p>
                O catálogo completo e o histórico são preservados. O cache de
                capas é limitado automaticamente.
              </p>
              <div className="actions">
                <button
                  onClick={() =>
                    run(async () => {
                      const native = await navigator.storage?.estimate();
                      const chunks = await db.catalog.toArray(),
                        images = await db.images.toArray();
                      setEstimate(
                        `Catálogo compactado: ${(chunks.reduce((n, c) => n + c.payload.size, 0) / 1048576).toFixed(1)} MB · Imagens: ${(images.reduce((n, c) => n + c.size, 0) / 1048576).toFixed(1)} MB · Origem: ${((native?.usage || 0) / 1048576).toFixed(1)} / ${((native?.quota || 0) / 1048576).toFixed(0)} MB`,
                      );
                    })
                  }
                >
                  Estimar tamanho
                </button>
                <button
                  onClick={() =>
                    run(async () => {
                      await db.images.clear();
                      setNotice("Imagens em cache removidas.");
                    })
                  }
                >
                  Limpar imagens
                </button>
                <button
                  onClick={() =>
                    run(async () => {
                      const rows = await db.media.toArray();
                      await db.catalog.clear();
                      await db.media.bulkDelete(
                        rows
                          .filter(
                            (m) =>
                              !m.favorite &&
                              !m.lastWatched &&
                              !m.customized &&
                              !m.watched &&
                              !m.position,
                          )
                          .map((m) => m.id),
                      );
                      setNotice(
                        "Catálogo limpo. Favoritos e histórico preservados.",
                      );
                      await load();
                    })
                  }
                >
                  Limpar catálogo sem histórico
                </button>
              </div>
              <p>{estimate}</p>
            </section>
          )}
          {tab === "TMDB" && (
            <section>
              <h3>Metadados adicionais</h3>
              <label>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.tmdbEnabled}
                  onChange={(e) => save({ tmdbEnabled: e.target.checked })}
                />{" "}
                Sincronizar filmes e séries com o TMDB
              </label>
              <p>Cadastre o token TMDB no painel web da TV. Abra Configurações → Dispositivo para ver o endereço e a Device Key.</p>
              <p>{settings.tmdbToken ? "Token cadastrado." : "Token pendente."}</p>
              {tmdbStatus && <p role="status">{tmdbStatus}</p>}
              <p>
                Quando ativado, o TMDB tem prioridade nos títulos encontrados.
                Desative para voltar aos dados da lista. Este produto usa a API
                TMDB, mas não é endossado ou certificado pelo TMDB.
              </p>
            </section>
          )}
          {tab === "Sobre" && (
            <section>
              <h2>TOP PLAYER 1.10.0</h2>
              <p>Desenvolvido por Jefferson Leite Costa.</p>
              <h3>Créditos e licenças</h3>
              <p>Tizen-IPTV-Player · Copyright © 2026 Rusty24h · Licença MIT</p>
              <button ref={licenseTrigger} onClick={() => licenseDialog.current?.showModal()}>
                Licença de terceiros
              </button>
              <dialog ref={licenseDialog} className="modal license-dialog"
                aria-labelledby="license-title"
                onClose={() => licenseTrigger.current?.focus()}>
                <h3 id="license-title">Licença de terceiros</h3>
                <button autoFocus onClick={() => licenseDialog.current?.close()}>
                  Fechar licença
                </button>
                <pre className="license-text">{thirdPartyLicense}</pre>
              </dialog>
              <p>Este produto usa a API TMDB e não é endossado nem certificado pelo TMDB.</p>
              <a
                href="https://www.themoviedb.org"
                target="_blank"
                rel="noreferrer"
              >
                The Movie Database
              </a>
            </section>
          )}
          <p role="status">{notice}</p>
        </div>
      </div>
    </div>
  );
}
