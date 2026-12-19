import { TVSelect } from "../components/TVSelect";
import { ParentalControl } from "../components/ParentalControl";
import thirdPartyLicense from "../../licenses/Rusty24h-Tizen-IPTV-Player-MIT.txt?raw";
import dependencyLicenses from "../../licenses/dependencies.txt?raw";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useStore } from "../app/store";
import { db } from "../database/db";
import { resetImageCache } from "../cache/images";
import { SourceSettings } from "./SourceSettings";
import { ColorPicker } from "../components/ColorPicker";
import { ImportFile } from "../components/ImportFile";
import { importVpnProfile, localVpnProfile } from "../vpn/localProfile";
import { Subtitle } from "../components/Subtitle";
import { useShallow } from "zustand/react/shallow";
import { resetDevicePin, deviceIdentity, formatDeviceKey } from "../services/device";
import { formatsFor, formatLabels } from "../player/formats";
import type { StreamFormat } from "../models";
const TvNetworkPairing = lazy(() =>
  import("../components/TvNetworkPairing").then((module) => ({
    default: module.TvNetworkPairing,
  })),
);
const tabs = [
  "Geral",
  "Controle dos pais",
  "Aparência",
  "Player",
  "Legendas",
  "Listas IPTV",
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
    vpnProfile,
  } = useStore(useShallow((s) => ({
    settings: s.settings, sources: s.sources, items: s.items, configure: s.configure,
    load: s.load, vpnProfile: s.vpnProfile,
  })));
  const [tab, setTab] = useState<string | null>(
      initialTab === "Geral" ? null : initialTab,
    ),
    [notice, setNotice] = useState(""),
    [estimate, setEstimate] = useState("");
  const [identity, setIdentity] = useState(deviceIdentity);
  const [allowedFormats, setAllowedFormats] = useState(
    new Set<StreamFormat>(["auto"]),
  );
  const licenseDialog = useRef<HTMLDialogElement>(null);
  const [localProfile, setLocalProfile] = useState<Awaited<ReturnType<typeof localVpnProfile>>>(null);
  const profile = localProfile || vpnProfile;
  const licenseTrigger = useRef<HTMLButtonElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panel = screen.current?.querySelector<HTMLElement>(".settings-content");
    if (panel) panel.scrollTop = 0;
  }, [tab]);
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
      if (e.defaultPrevented || !tab) return;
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
  return (
    <div ref={screen} className="settings-screen">
      <header>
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
                <input type="checkbox" role="switch" checked={settings.showClock}
                  onChange={(e) => save({ showClock: e.target.checked })} />{" "}
                Mostrar hora e data no cabeçalho
              </label>
              {settings.showClock && <label>
                Formato da hora
                <TVSelect aria-label="Formato da hora" value={settings.clockFormat}
                  onChange={(e) => save({ clockFormat: e.target.value === "12h" ? "12h" : "24h" })}>
                  <option value="24h">24 horas</option>
                  <option value="12h">12 horas</option>
                </TVSelect>
              </label>}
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
          {tab === "Controle dos pais" && <section>
            <h2>Controle dos pais</h2>
            <ParentalControl manage />
          </section>}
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
                Identificar idiomas diretamente na TV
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
                  defaultValue={settings.gatewayUrl}
                  onBlur={(e) => {
                    if (e.target.value !== useStore.getState().settings.gatewayUrl)
                      void save({ gatewayUrl: e.target.value });
                  }}
                />
              </label>
              <label>
                Token do gateway
                <input
                  type="password"
                  defaultValue={settings.gatewayToken}
                  onBlur={(e) => {
                    if (e.target.value !== useStore.getState().settings.gatewayToken)
                      void save({ gatewayToken: e.target.value });
                  }}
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
              <div className="device-columns" onKeyDown={(event) => {
                const target = event.target as HTMLElement;
                if (event.key === "ArrowRight" && target.closest(".tv-network-pairing")) {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.querySelector<HTMLButtonElement>(".device-management button")?.focus();
                } else if (event.key === "ArrowLeft" && target.closest(".device-management")) {
                  if (target instanceof HTMLInputElement && !target.readOnly) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const pairing = event.currentTarget.querySelector(".tv-network-pairing");
                  (pairing?.querySelector<HTMLElement>("button") || pairing?.querySelector<HTMLElement>("input"))?.focus();
                }
              }}>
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
                    <dd>{formatDeviceKey(identity.pin)}</dd>
                  </dl>
                  <button onClick={() => {
                    try {
                      setIdentity(resetDevicePin());
                      setNotice("Nova Device Key gerada. Conecte novamente os dispositivos usando a chave exibida acima.");
                    } catch {
                      setNotice("Não foi possível redefinir a Device Key. Tente novamente.");
                    }
                  }}>Redefinir Device Key</button>
                  <p>
                    O QR Code aponta para o endereço desta TV na rede local. O
                    computador não participa da conexão.
                  </p>
                  <label>
                    Endereço do gerenciador externo (opcional)
                    <input type="password" autoComplete="off"
                      placeholder="https://painel.exemplo:8790/"
                      defaultValue={settings.managerUrl}
                      onBlur={(e) => {
                        const managerUrl = e.currentTarget.value.trim();
                        if (managerUrl !== useStore.getState().settings.managerUrl)
                          void save({ managerUrl });
                      }} />
                  </label>
                  <p>O gerenciador externo é um servidor próprio para enviar e atualizar listas remotamente. Para administrar somente nesta rede, use o QR Code e o acesso web da TV.</p>
                  {settings.managerUrl && <p role="status">{useStore.getState().managerStatus}</p>}
                </div>
              </div>
            </section>
          )}
          {tab === "Armazenamento" && (
            <section>
              <h2>Armazenamento e cache</h2>
              <p>O catálogo contém os nomes, categorias e links das suas listas. As capas ficam em um cache limitado e são baixadas conforme você navega.</p>
              <p>Recarregar capas remove as imagens salvas para permitir uma nova tentativa de download. Limpar catálogo remove os títulos importados sem histórico. Depois, atualize as listas para baixar o catálogo novamente.</p>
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
                      await resetImageCache();
                      setNotice("As capas serão baixadas novamente ao abrir o catálogo.");
                    })
                  }
                >
                  Recarregar capas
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
                  onChange={(e) => {
                    if (e.target.checked && !settings.tmdbToken.trim()) {
                      setNotice("Para ativar o TMDB, cadastre o token na interface web. Em Dispositivo, ative o acesso pela rede e abra o endereço da TV.");
                      return;
                    }
                    void save({ tmdbEnabled: e.target.checked });
                  }}
                />{" "}
                Consultar o TMDB ao abrir detalhes
              </label>
              {settings.tmdbEnabled && <label>
                <input type="checkbox" role="switch" checked={settings.tmdbLibrarySync}
                  onChange={(e) => save({ tmdbLibrarySync: e.target.checked })} />
                Sincronizar toda a biblioteca enquanto estiver em Configurações
              </label>}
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
              <h2>TOP PLAYER {__APP_VERSION__}</h2>
              <p>Desenvolvido por Jefferson Leite Costa. Código aberto sob a licença MIT.</p>
              <h3>Aviso sobre conteúdo</h3>
              <p><strong>O TOP PLAYER é apenas um reprodutor de mídia M3U. Não vende assinaturas de TV nem fornece canais, listas IPTV ou vídeos.</strong></p>
              <p>O aplicativo reproduz as fontes adicionadas pelo usuário.</p>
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
                <pre className="license-text" tabIndex={0} aria-label="Texto completo das licenças"
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.scrollBy(0, e.key === "ArrowDown" ? 100 : -100);
                  }}>{thirdPartyLicense + "\n\n" + dependencyLicenses}</pre>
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
