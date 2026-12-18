import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { normalizeMac } from "./src/lan/mac";
import { phonePage, phoneScript } from "./src/lan/page";

export default defineConfig({
  base: "./",
  // Versão única: vem do package.json e é usada no app, no painel e no config.xml empacotado.
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { target: "chrome80" },
  plugins: [{
    name: "local-device-panel",
    apply: "serve",
    configureServer(server) {
      const mac = "02:00:00:00:00:01";
      const sessions = new Map<string, number>();
      const sources = new Map<string, {
        name: string; type: string; url: string; epg: string;
        username: string; password: string; salt: string; pinHash?: Buffer;
      }>();
      let tmdb = { enabled: false, token: "" };
      let vpn: { name: string; profile: string } | undefined;
      server.middlewares.use("/painel-teste", async (req, res) => {
        const path = req.url?.split("?")[0];
        const reply = (status: number, data: unknown, type = "application/json") => {
          res.writeHead(status, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
          res.end(type === "application/json" ? JSON.stringify(data) : String(data));
        };
        if (req.method === "GET" && path === "/") {
          return reply(200, phonePage
            .replace("Informe o endereço MAC exibido em Configurações → Dispositivo na TV.",
              `Simulação local. Use o MAC ${mac} e a Device Key ABCD-2345.`)
            .replace("<h1>TOP PLAYER • Sua TV</h1>", `<aside id="sidebar" hidden>
              <strong><span>▶</span> TOP PLAYER</strong>
              <nav aria-label="Painel"><button data-section="">Visão geral</button>
              <button data-section="lists">Listas IPTV</button><button data-section="metadata">TMDB</button>
              <button data-section="wireguard">VPN WireGuard</button></nav></aside>
              <header class="dashboard-heading"><h1>Sua TV</h1><span>Ambiente de teste</span></header>`)
            .replace('<div id="panel" hidden><h2>Fontes da TV</h2><ul id="sources"></ul><h2>Adicionar fonte</h2>', `
              <div id="panel" hidden>
              <details class="panel-block" id="lists"><summary><strong>Listas cadastradas</strong><small>Consulte suas fontes e desbloqueie listas protegidas.</small><span class="card-action">Gerenciar listas</span></summary><ul id="sources"></ul></details>
              <details class="panel-block" id="add-list"><summary><strong>Adicionar lista</strong><small>Cadastre uma fonte M3U ou Xtream com guia e PIN opcional.</small><span class="card-action">Adicionar lista</span></summary>`)
            .replace("<button>Salvar na TV</button></form></div>", `
              <label>PIN da lista (opcional)<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4"></label>
              <button>Salvar lista</button></form></details>
              <details class="panel-block" id="metadata"><summary><strong>TMDB</strong><small>Configure capas e sinopses de filmes e séries.</small><span class="card-action">Configurar TMDB</span></summary>
              <form id="tmdb">
                <label><input type="checkbox" name="enabled" style="width:auto"> Sincronizar metadados</label>
                <label>Token de leitura<input name="token" type="password" autocomplete="off" placeholder="Deixe vazio para manter o token salvo"></label>
                <button>Salvar TMDB</button>
              </form></details>
              <details class="panel-block" id="wireguard"><summary><strong>VPN WireGuard</strong><small>Importe um perfil WireGuard para a simulação.</small><span class="card-action">Importar perfil</span></summary>
              <form id="vpn">
                <label>Perfil WireGuard (.conf)<input type="file" name="profile" accept=".conf" required></label>
                <button>Importar perfil</button>
              </form></details>
              <p id="configuration" role="status"></p>
              </div>`)
            .replace("</style>", `
              body{max-width:1080px;margin:48px auto 32px;padding:0 24px;
                background:radial-gradient(ellipse at top right,#391321,transparent 48%),#0e1015;
                color:#f4f5f7;line-height:1.5}
              body.connected{padding-left:248px}
              #sidebar{position:fixed;inset:0 auto 0 0;width:208px;padding:24px 16px;
                box-sizing:border-box;background:#11141c;border-right:1px solid #323949}
              #sidebar strong span{color:#ff4056}
              #sidebar nav{margin-top:28px}
              #sidebar button{text-align:left;background:transparent;border:0}
              #sidebar button:hover,#sidebar button[aria-current="true"]{background:#4c1927}
              .dashboard-heading{display:flex;justify-content:space-between;align-items:center;gap:12px}
              .dashboard-heading span{color:#ffb2bd;border:1px solid #8a3547;border-radius:999px;padding:5px 12px;font-size:.8rem}
              body.connected #status{padding:16px 20px;border:1px solid #287c57;border-radius:14px;background:#12271f;color:#a9f3c9}
              @media(max-width:800px){
                body.connected{padding-left:24px}
                #sidebar{position:static;width:auto;border:0;padding:0;background:transparent}
                #sidebar nav{display:flex;flex-wrap:wrap;gap:4px;margin:12px 0}
                #sidebar button{width:auto;padding:6px 10px;margin:0}
              }
              h1{font-size:clamp(1.6rem,5vw,2.25rem);line-height:1.2;margin:0 0 12px}
              #status,#configuration,small{color:#bac0ce}
              #panel:not([hidden]){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
                align-items:start;gap:14px;margin:24px 0}
              #configuration,.panel-block[open]{grid-column:1 / -1}
              #configuration{margin:0}
              @media(max-width:560px){
                #panel:not([hidden]){grid-template-columns:minmax(0,1fr)}
              }
              #connect,.panel-block{background:#171b24;border:1px solid #323949;border-radius:14px}
              #connect{padding:8px 20px 16px;margin:24px 0}
              .panel-block{overflow:hidden}
              .panel-block summary{cursor:pointer;padding:22px 20px;font-weight:700}
              .panel-block summary small{display:block;font-weight:400;margin:6px 0 12px}
              .card-action{display:inline-block;background:#a72035;color:#fff;border-radius:8px;padding:6px 10px;font-size:.85rem}
              .panel-block summary:hover{background:#202635}
              .panel-block[open] summary{border-bottom:1px solid #323949;background:#202635}
              .panel-block>form,.panel-block>ul{margin:0;padding:8px 20px 18px}
              #sources{list-style:none}
              #sources:empty::before{content:"Nenhuma lista cadastrada.";display:block;padding-top:12px;color:#bac0ce}
              #sources li{padding:12px 0}
              #sources li+li{border-top:1px solid #323949}
              #sources form{margin-top:6px}
              #sources p:empty{display:none}
              button{background:#ed3045;border-color:#ed3045;font-weight:700;cursor:pointer}
              button:disabled{opacity:.6;cursor:wait}
              input,select{background:#10141c;border-color:#424b5d}
              :focus-visible{outline:2px solid #ff7a89;outline-offset:3px}
              </style>`)
            .replace("Use o celular na mesma rede. O TOP PLAYER precisa permanecer aberto na TV. O acesso termina ao desligá-lo nas Configurações.", "Ambiente de teste. As configurações ficam em memória e o perfil VPN é apenas importado.")
            .replace('src="/panel.js"', 'src="/painel-teste/panel.js"'), "text/html");
        }
        if (req.method === "GET" && path === "/panel.js") {
          return reply(200, phoneScript
            .replace("fetch(path,", 'fetch("/painel-teste"+path,')
            .replace("Conectado diretamente à sua TV", "Conectado à TV simulada")
            .replace("panel.hidden=false;", 'panel.hidden=false;document.body.classList.add("connected");document.getElementById("sidebar").hidden=false;')
            .replace("await refresh();document.getElementById('form')", "await refresh();await refreshConfiguration();document.getElementById('form')")
            .replace("li.textContent=source.name;list.append(li);", `
              li.textContent = source.name + (source.protected ? " · Protegida por PIN" : "");
              const form = document.createElement("form");
              if (source.protected) {
                const pin = document.createElement("input");
                pin.name = "pin"; pin.type = "password"; pin.inputMode = "numeric";
                pin.pattern = "[0-9]{4}"; pin.required = true; pin.maxLength = 4;
                pin.setAttribute("aria-label", "PIN de " + source.name);
                form.append(pin);
              }
              const button = document.createElement("button");
              button.textContent = source.protected ? "Desbloquear lista" : "Ver lista";
              const details = document.createElement("p");
              details.setAttribute("role", "status");
              form.append(button, details);
              form.onsubmit = async (event) => {
                event.preventDefault();
                try {
                  const sourceDetails = await request("/api/source", {id: source.id, pin: new FormData(form).get("pin")});
                  details.textContent = "Tipo " + sourceDetails.type + " · EPG " + (sourceDetails.epg ? "configurado" : "ausente");
                  form.reset();
                } catch (error) { details.textContent = error.message; }
              };
              li.append(form);list.append(li);`)
            .replace("})()", `
              const configuration = document.getElementById("configuration");
              const sections = document.querySelectorAll(".panel-block");
              const menu = document.querySelectorAll("#sidebar button");
              function showSection(id) {
                sections.forEach((section) => {
                  section.hidden = Boolean(id) && section.id !== id;
                  section.open = section.id === id;
                });
                menu.forEach((entry) => {
                  const active = entry.dataset.section === id ||
                    (id === "add-list" && entry.dataset.section === "lists");
                  if (active) entry.setAttribute("aria-current", "true");
                  else entry.removeAttribute("aria-current");
                });
              }
              showSection("");
              menu.forEach((button) => button.onclick = () => showSection(button.dataset.section));
              sections.forEach((section) => {
                section.querySelector("summary").onclick = (event) => {
                  event.preventDefault();
                  showSection(section.open ? "" : section.id);
                  section.querySelector("summary").focus();
                };
              });
              const tmdbForm = document.getElementById("tmdb");
              async function refreshConfiguration() {
                const data = await request("/api/configuration");
                tmdbForm.elements.enabled.checked = data.tmdbEnabled;
                configuration.textContent = (data.hasToken ? "Token TMDB salvo" : "Token TMDB ausente") +
                  " · " + (data.vpnName ? "Perfil VPN importado: " + data.vpnName : "Perfil VPN ausente");
              }
              tmdbForm.onsubmit = async (event) => {
                event.preventDefault();
                try {
                  await request("/api/tmdb", {enabled: tmdbForm.elements.enabled.checked, token: tmdbForm.elements.token.value});
                  tmdbForm.elements.token.value = "";
                  await refreshConfiguration();
                } catch (error) { configuration.textContent = error.message; }
              };
              const vpnForm = document.getElementById("vpn");
              vpnForm.onsubmit = async (event) => {
                event.preventDefault();
                try {
                  const file = vpnForm.elements.profile.files[0];
                  if (!file || file.size > 16384) throw Error("Selecione um perfil .conf de até 16 KB.");
                  await request("/api/vpn", {name: file.name, profile: await file.text()});
                  vpnForm.reset();
                  await refreshConfiguration();
                } catch (error) { configuration.textContent = error.message; }
              };
            })()`)
            .replace("Fonte salva. A TV está atualizando a biblioteca.", "Fonte salva na simulação."), "text/javascript");
        }
        try {
          if (path?.startsWith("/api/") && path !== "/api/pair" &&
              (sessions.get(req.headers.authorization?.slice(7) || "") ?? 0) <= Date.now())
            return reply(403, { error: "Entre com o MAC e a Device Key." });
          if (req.method === "GET" && path === "/api/sources")
            return reply(200, { sources: [...sources].map(([id, source]) => ({
              id, name: source.name, protected: !!source.pinHash,
            })) });
          if (req.method === "GET" && path === "/api/configuration")
            return reply(200, { tmdbEnabled: tmdb.enabled, hasToken: !!tmdb.token, vpnName: vpn?.name });
          if (req.method !== "POST" || !["/api/pair", "/api/sources", "/api/source", "/api/tmdb", "/api/vpn"].includes(path || ""))
            return reply(404, { error: "Página não encontrada." });
          let body = "";
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 32768) return reply(413, { error: "Dados muito longos." });
          }
          const data = JSON.parse(body);
          if (path === "/api/source") {
            const source = sources.get(data.id);
            if (!source) return reply(404, { error: "Lista não encontrada." });
            if (source.pinHash && (typeof data.pin !== "string" || !/^\d{4}$/.test(data.pin) ||
                !timingSafeEqual(source.pinHash, scryptSync(data.pin, source.salt, 32))))
              return reply(403, { error: "PIN incorreto." });
            return reply(200, { type: source.type, epg: !!source.epg });
          }
          if (path === "/api/tmdb") {
            if (typeof data.enabled !== "boolean" || typeof data.token !== "string")
              return reply(400, { error: "Configuração TMDB inválida." });
            const token = data.token.trim() || tmdb.token;
            if (data.enabled && !token) return reply(400, { error: "Informe o token TMDB." });
            tmdb = { enabled: data.enabled, token };
            return reply(200, { saved: true });
          }
          if (path === "/api/vpn") {
            if (typeof data.name !== "string" || !/\.conf$/i.test(data.name) ||
                typeof data.profile !== "string" || !/^\s*\[Interface\]/mi.test(data.profile) ||
                !/^\s*\[Peer\]/mi.test(data.profile))
              return reply(400, { error: "Selecione um perfil WireGuard válido." });
            vpn = { name: data.name.slice(0, 120), profile: data.profile };
            return reply(200, { saved: true });
          }
          if (path === "/api/pair") {
            if (normalizeMac(data.mac) !== normalizeMac(mac) || String(data.deviceKey).replace(/[\s-]/g, "").toUpperCase() !== "ABCD2345")
              return reply(403, { error: "MAC ou Device Key incorretos." });
            for (const [key, expires] of sessions) if (expires <= Date.now()) sessions.delete(key);
            const session = randomBytes(24).toString("hex");
            sessions.set(session, Date.now() + 30 * 60_000);
            return reply(200, { session });
          }
          if (typeof data.name !== "string" || !data.name.trim())
            return reply(400, { error: "Informe o nome da fonte." });
          if (data.pin && (typeof data.pin !== "string" || !/^\d{4}$/.test(data.pin)))
            return reply(400, { error: "O PIN deve ter quatro dígitos." });
          if (!["m3u", "xtream"].includes(data.type) ||
              ![data.url, ...(data.epg ? [data.epg] : [])].every(
                (url) => typeof url === "string" && /^https?:\/\//i.test(url) && new URL(url).hostname,
              ))
            return reply(400, { error: "Confira o tipo e os endereços HTTP ou HTTPS da lista e do EPG." });
          const salt = randomBytes(16).toString("hex");
          sources.set(randomUUID(), {
            name: data.name.trim().slice(0, 120),
            type: data.type, url: data.url, epg: data.epg || "",
            username: String(data.username || ""), password: String(data.password || ""),
            salt, pinHash: data.pin ? scryptSync(data.pin, salt, 32) : undefined,
          });
          reply(200, { saved: true });
        } catch {
          reply(400, { error: "Dados inválidos." });
        }
      });
    },
  }],
});
