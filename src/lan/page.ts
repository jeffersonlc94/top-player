export const phonePage = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TOP PLAYER • TV</title><style>body{font:17px Arial;background:#101218;color:#fff;max-width:600px;margin:30px auto;padding:20px}input,button,select{box-sizing:border-box;width:100%;padding:14px;margin:8px 0;border-radius:10px;border:1px solid #666;background:#242831;color:white;font:inherit}button{background:#14745b}label{display:block;margin-top:12px}small{color:#bbb}form{margin-top:24px}h1{font-size:26px}.source-credentials[data-type="xtream"]{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px}@media(max-width:560px){.source-credentials[data-type="xtream"]{grid-template-columns:1fr}}</style><h1>TOP PLAYER • Sua TV</h1><p id="status">Informe o endereço MAC exibido em Configurações → Dispositivo na TV.</p><form id="connect"><div id="mac-step"><label>Endereço MAC da TV<input name="mac" required maxlength="17" placeholder="AA:BB:CC:DD:EE:FF" autocomplete="off" spellcheck="false"></label><button type="button" id="next-step">Continuar</button></div><div id="key-step" hidden><label>Device Key da TV<input name="deviceKey" type="password" maxlength="9" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX" disabled></label><button type="submit">Conectar</button><button type="button" id="back-step">Alterar endereço MAC</button></div></form><div id="panel" hidden><h2>Fontes da TV</h2><ul id="sources"></ul><h2>Adicionar fonte</h2><form id="form"><label>Tipo<select name="type"><option value="m3u">Lista M3U</option><option value="xtream">Xtream Codes</option></select></label><div class="source-credentials"><label>Nome da lista<input name="name" required maxlength="120"></label><label><span data-url-label>URL da fonte</span><input name="url" type="url" required></label><label><span data-user-label>Usuário (se necessário)</span><input name="username" autocomplete="off"></label><label><span data-password-label>Senha (se necessária)</span><input name="password" type="password" autocomplete="off"></label></div><label>URL do EPG (opcional)<input name="epg" type="url"></label><button>Salvar na TV</button></form></div><small>Use o celular na mesma rede. O TOP PLAYER precisa permanecer aberto na TV. O acesso termina ao desligá-lo nas Configurações.</small><script src="/panel.js"></script></html>`;

export const phoneScript = `(async()=>{
let session="";const status=document.getElementById("status"),panel=document.getElementById("panel");
const invitation=new URLSearchParams(location.hash.slice(1)).get("pair");
history.replaceState(null,"",location.pathname);
async function request(path,data){const r=await fetch(path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})},body:data?JSON.stringify(data):undefined});const value=await r.json();if(!r.ok)throw Error(value.error||'Não foi possível concluir.');return value;}
async function refresh(){const data=await request('/api/sources');const list=document.getElementById('sources');list.replaceChildren();for(const source of data.sources){const li=document.createElement('li');li.textContent=source.name;list.append(li);}}
const connect=document.getElementById("connect");
const macField=connect.elements.namedItem("mac"),keyField=connect.elements.namedItem("deviceKey");
const back=document.getElementById("back-step");
function showKeyStep(show){
  document.getElementById("mac-step").hidden=show;
  document.getElementById("key-step").hidden=!show;
  keyField.disabled=!show;
  keyField.value="";
  status.textContent=show?"Informe a Device Key de oito caracteres exibida na TV.":"Informe o endereço MAC em Configurações → Dispositivo na TV.";
  (show?keyField:macField).focus();
}
function nextStep(){
  const valid=/^(?:[0-9a-f]{12}|[0-9a-f]{2}(?::[0-9a-f]{2}){5}|[0-9a-f]{2}(?:-[0-9a-f]{2}){5})$/i.test(macField.value.trim());
  macField.setCustomValidity(valid?"":"Informe um endereço MAC válido.");
  if(macField.reportValidity())showKeyStep(true);
}
macField.oninput=()=>{
  const value=macField.value;
  const caret=value.slice(0,macField.selectionStart).replace(/[^0-9a-f]/gi,"").length;
  const digits=value.replace(/[^0-9a-f]/gi,"").slice(0,12).toUpperCase();
  const masked=(digits.match(/.{1,2}/g)||[]).join(":");
  if(value!==masked){
    macField.value=masked;
    const position=Math.min(masked.length,caret+Math.floor(Math.max(0,caret-1)/2));
    macField.setSelectionRange(position,position);
  }
  macField.setCustomValidity("");
};
macField.onpaste=event=>{
  if(!event.clipboardData)return;
  event.preventDefault();
  const digits=event.clipboardData.getData("text").replace(/[^0-9a-f]/gi,"");
  macField.setRangeText(digits,macField.selectionStart,macField.selectionEnd,"end");
  macField.oninput();
};
macField.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();nextStep();}};
document.getElementById("next-step").onclick=nextStep;
back.onclick=()=>showKeyStep(false);
const addSource=document.getElementById("form");
function updateSourceFields(){
  const type=addSource.elements.namedItem("type").value, xtream=type==="xtream";
  addSource.querySelector(".source-credentials").dataset.type=type;
  addSource.querySelector("[data-url-label]").textContent=xtream?"URL do servidor + porta":"URL da fonte";
  addSource.querySelector("[data-user-label]").textContent=xtream?"Nome de usuário":"Usuário (se necessário)";
  addSource.querySelector("[data-password-label]").textContent=xtream?"Senha":"Senha (se necessária)";
  addSource.elements.namedItem("url").placeholder=xtream?"http://servidor:8080":"";
  addSource.elements.namedItem("username").required=xtream;
  addSource.elements.namedItem("password").required=xtream;
}
addSource.elements.namedItem("type").onchange=updateSourceFields;
addSource.onreset=()=>setTimeout(updateSourceFields,0);
updateSourceFields();
connect.onsubmit=async e=>{e.preventDefault();if(keyField.disabled){nextStep();return;}const button=connect.querySelector('button[type="submit"]');button.disabled=true;back.disabled=true;try{const pair=await request("/api/pair",{mac:macField.value,deviceKey:keyField.value,invitation});session=pair.session;connect.reset();connect.hidden=true;status.textContent='Conectado diretamente à sua TV';panel.hidden=false;await refresh();document.getElementById('form').onsubmit=async e=>{e.preventDefault();try{const data=Object.fromEntries(new FormData(e.target));await request('/api/sources',data);e.target.reset();status.textContent='Fonte salva. A TV está atualizando a biblioteca.';await refresh();}catch(error){status.textContent=error.message;}};}catch(error){status.textContent=error.message||'Acesso indisponível. Gere outro QR Code na TV.';connect.hidden=false;}finally{button.disabled=false;back.disabled=false;}};
})()`;

export const tvPanelPage = phonePage
            .replace("<h1>TOP PLAYER • Sua TV</h1>", `<aside id="sidebar" hidden>
              <strong><span>▶</span> TOP PLAYER</strong>
              <nav aria-label="Painel"><button data-section="">Visão geral</button>
              <button data-section="lists">Listas IPTV</button><button data-section="tmdb">TMDB</button>
              <button data-section="vpn">VPN WireGuard</button></nav></aside>
              <header class="dashboard-heading"><h1>Sua TV</h1></header>`)
            .replace('<div id="panel" hidden><h2>Fontes da TV</h2><ul id="sources"></ul><h2>Adicionar fonte</h2>', `
              <div id="panel" hidden>
              <details class="panel-block" id="lists"><summary><strong>Listas cadastradas</strong><small id="sources-count">Carregando listas da TV…</small><span class="card-action">Gerenciar listas</span></summary><div class="source-tools"><button type="button" id="reload-sources">Atualizar listas da TV</button></div><ul id="sources"></ul></details>
              <details class="panel-block" id="add-list"><summary><strong>Adicionar lista</strong><small>Cadastre uma fonte M3U ou Xtream com guia de programação.</small><span class="card-action">Adicionar lista</span></summary>`)
  .replace("<button>Salvar na TV</button></form></div>", `
              <button>Salvar na TV</button></form></details>
              <details class="panel-block" id="tmdb">
                <summary><strong>TMDB</strong><small>Sincronize capas e sinopses de filmes e séries.</small><span class="card-action">Configurar TMDB</span></summary>
                <form id="tmdb-form">
                  <p id="tmdb-info" role="status"></p>
                  <label class="check"><input type="checkbox" name="enabled" role="switch"> Sincronizar filmes e séries</label>
                  <label>Token de leitura TMDB<input name="token" type="password" maxlength="4096" autocomplete="off" placeholder="Deixe em branco para manter o token salvo"></label>
                  <button>Salvar TMDB</button>
                </form>
              </details>
              <details class="panel-block" id="vpn">
                <summary><strong>VPN WireGuard</strong><small>Importe um perfil para a TV.</small><span class="card-action">Importar perfil</span></summary>
                <form id="vpn-form">
                  <p id="vpn-info" role="status"></p>
                  <label>Perfil WireGuard (.conf)<input type="file" name="profile" accept=".conf" required></label>
                  <button>Importar perfil</button>
                  <small>Para ativar o túnel, use um gateway com controle WireGuard habilitado.</small>
                </form>
              </details>
              </div>`)
            .replace("</style>", `
              body{max-width:1080px;min-height:calc(100vh - 80px);margin:48px auto 32px;padding:0 24px;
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
              #sources summary{padding:8px 0;background:transparent;border:0}
              .check{display:flex;align-items:center;gap:10px}
              .check input{width:auto;accent-color:#ed3045}
              #sources p:empty{display:none}
              .source-tools{padding:0 20px}
              button{background:#ed3045;border-color:#ed3045;font-weight:700;cursor:pointer}
              button:disabled{opacity:.6;cursor:wait}
              input,select{background:#10141c;border-color:#424b5d}
              :focus-visible{outline:2px solid #ff7a89;outline-offset:3px}
              </style>`);

export const tvPanelScript = phoneScript
  .replace("panel.hidden=false;", 'panel.hidden=false;document.body.classList.add("connected");document.getElementById("sidebar").hidden=false;')
  .replace("list.append(li);}}", "li.append(editSource(source));list.append(li);}document.getElementById('sources-count').textContent=data.sources.length===1?'1 lista cadastrada na TV':data.sources.length+' listas cadastradas na TV';}")
  .replace("await refresh();document.getElementById", "void refreshSources();void loadOptions();document.getElementById")
  .replace("})()", `
              async function refreshSources() {
                const button = document.getElementById("reload-sources");
                const info = document.getElementById("sources-count");
                button.disabled = true;
                info.textContent = "Carregando listas da TV…";
                try { await refresh(); }
                catch (error) { info.textContent = error.message; }
                finally { button.disabled = false; }
              }
              document.getElementById("reload-sources").onclick = refreshSources;
              function editSource(source) {
                const editor = document.createElement("details");
                editor.innerHTML = \`<summary>Editar lista</summary><form>
                  <label>Nome<input name="name" required maxlength="120"></label>
                  <label>URL da fonte<input name="url" type="url" required></label>
                  <label>Usuário<input name="username" autocomplete="off"></label>
                  <label>Senha<input name="password" type="password" autocomplete="off" placeholder="Deixe em branco para manter a senha salva"></label>
                  <fieldset><legend>EPG desta lista</legend>
                    <label>URL do EPG<input name="epg" type="url"></label>
                    <label class="check"><input type="checkbox" name="clearEpg"> Remover URL do EPG</label>
                  </fieldset>
                  <button disabled>Salvar alterações</button><p role="status"></p></form>\`;
                const form = editor.querySelector("form");
                const info = form.querySelector("p");
                const fields = ["name", "url", "username", "password", "epg"];
                let original, loading = false;
                form.elements.namedItem("name").value = source.name;
                editor.ontoggle = async () => {
                  if (!editor.open || loading || original) return;
                  loading = true;
                  info.textContent = "Carregando dados salvos na TV…";
                  try {
                    const saved = await request("/api/sources/details", { id: source.id });
                    original = {};
                    for (const field of fields) {
                      original[field] = saved[field] || "";
                      form.elements.namedItem(field).value = original[field];
                    }
                    form.querySelector("button").disabled = false;
                    info.textContent = "";
                  } catch (error) {
                    info.textContent = error.message + " Feche e reabra a edição para tentar de novo.";
                  } finally { loading = false; }
                };
                bindForm(form, async (data) => {
                  if (!original) return;
                  const changes = { id: source.id, name: data.get("name") };
                  for (const field of fields.slice(1)) {
                    const value = data.get(field);
                    if (value !== original[field]) changes[field] = value;
                  }
                  if (data.has("clearEpg") || changes.epg === "") changes.clearEpg = "on";
                  await request("/api/sources/edit", changes);
                  await refresh();
                  status.textContent = "Alterações da lista salvas na TV.";
                });
                return editor;
              }
              function bindForm(form, save, info = form.querySelector("p")) {
                form.onsubmit = async (event) => {
                  event.preventDefault();
                  const button = form.querySelector("button");
                  button.disabled = true;
                  try { await save(new FormData(form)); }
                  catch (error) { info.textContent = error.message; }
                  finally { button.disabled = false; }
                };
              }
              const tmdb = document.getElementById("tmdb-form");
              const vpn = document.getElementById("vpn-form");
              const tmdbInfo = document.getElementById("tmdb-info");
              const vpnInfo = document.getElementById("vpn-info");
              async function loadTmdb() {
                const value = await request("/api/tmdb");
                tmdb.elements.namedItem("enabled").checked = value.enabled;
                tmdbInfo.textContent = value.configured ? "Token cadastrado." : "Token pendente.";
              }
              async function loadVpn() {
                const value = await request("/api/vpn");
                vpnInfo.textContent = value.name ? "Perfil salvo: " + value.name : "Nenhum perfil importado.";
              }
              function loadOptions() {
                void loadTmdb().catch((error) => tmdbInfo.textContent = error.message);
                void loadVpn().catch((error) => vpnInfo.textContent = error.message);
              }
              bindForm(tmdb, async (data) => {
                await request("/api/tmdb", { token: data.get("token"), enabled: data.has("enabled") });
                tmdb.reset();
                await loadTmdb();
                tmdbInfo.textContent = "Configuração salva na TV. " + tmdbInfo.textContent;
              });
              bindForm(vpn, async (data) => {
                const file = data.get("profile");
                if (!/\\.conf$/i.test(file.name) || !file.size || file.size > 65536)
                  throw Error("Escolha um arquivo .conf de até 64 KB.");
                await request("/api/vpn", { name: file.name, config: await file.text() });
                vpn.reset();
                await loadVpn();
              });
              const sections = document.querySelectorAll(".panel-block");
              const menu = document.querySelectorAll("#sidebar button");
              function showSection(id) {
                if (id === "lists" && !document.getElementById("reload-sources").disabled)
                  void refreshSources();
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
})()`);
