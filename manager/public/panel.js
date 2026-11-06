const $ = (id) => document.getElementById(id);
let device = "",
  key = "",
  state = null;
const notice = (text) => ($("notice").textContent = text);
async function api(action = "", method = "GET", data) {
  const r = await fetch(
    "/api/devices/" + encodeURIComponent(device) + (action ? "/" + action : ""),
    {
      method,
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    },
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Não foi possível concluir");
  return result;
}
function safely(task) {
  return async (e) => {
    e?.preventDefault();
    try {
      await task(e);
    } catch (error) {
      notice(error.message);
    }
  };
}
function field(form, name) {
  return form.elements.namedItem(name);
}
function fill(form, data) {
  for (const e of form.elements)
    if (e.name && data[e.name] !== undefined) {
      if (e.type === "checkbox") e.checked = !!data[e.name];
      else e.value = data[e.name] ?? "";
    }
}
function tab(id) {
  for (const name of ["sources", "preferences", "vpn", "status"])
    $(name).hidden = name !== id;
}
function render() {
  const list = $("source-list");
  list.replaceChildren();
  for (const source of state.configuration.sources) {
    const card = document.createElement("article"),
      title = document.createElement("strong");
    title.textContent =
      source.name +
      " · " +
      source.type +
      (source.enabled ? "" : " · desativada");
    card.append(title);
    const edit = document.createElement("button");
    edit.textContent = "Editar";
    edit.onclick = () => {
      const f = $("source-form");
      f.reset();
      fill(f, source);
      f.hidden = false;
      field(f, "name").focus();
    };
    const remove = document.createElement("button");
    remove.textContent = "Remover";
    remove.onclick = safely(async () => {
      if (!confirm("Remover esta fonte e seu catálogo da TV?")) return;
      state.configuration.sources = state.configuration.sources.filter(
        (s) => s.id !== source.id,
      );
      await save();
    });
    card.append(edit, remove);
    list.append(card);
  }
  fill($("preferences-form"), state.configuration.settings);
  $("vpn-summary").textContent = state.vpn
    ? JSON.stringify(state.vpn, null, 2)
    : "Nenhum perfil importado";
  const dl = $("device-status");
  dl.replaceChildren();
  const data = {
    Conexão: state.online ? "TV conectada" : "TV sem contato recente",
    IP: state.device.ip || "Indisponível",
    MAC: state.device.mac || "Não disponibilizado",
    Catálogo: state.status.items || 0,
    "Programas EPG": state.status.programmes || 0,
    Aplicativo: state.status.version || "Aguardando",
    "Último contato": new Date(state.lastSeen).toLocaleString(),
  };
  for (const [k, v] of Object.entries(data)) {
    const dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = String(v);
    dl.append(dt, dd);
  }
}
async function reload() {
  state = await api();
  render();
}
async function save() {
  state = await api("configuration", "PUT", {
    version: state.version,
    configuration: state.configuration,
  });
  render();
  notice("Salvo. A TV aplica as alterações quando estiver conectada e livre.");
}
$("login").onsubmit = safely(async () => {
  device = field($("login"), "device").value.trim();
  key = field($("login"), "key").value.trim();
  await reload();
  $("login").hidden = true;
  $("workspace").hidden = false;
  field($("login"), "key").value = "";
  notice("Conectado.");
});
field($("login"), "device").value =
  new URLSearchParams(location.search).get("device") || "";
document
  .querySelectorAll("[data-tab]")
  .forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
$("logout").onclick = () => {
  key = "";
  state = null;
  location.reload();
};
$("reload").onclick = safely(async () => {
  await reload();
  notice("Dados atualizados.");
});
$("new-source").onclick = () => {
  const f = $("source-form");
  f.reset();
  field(f, "id").value =
    crypto.randomUUID?.() ||
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  f.hidden = false;
  field(f, "name").focus();
};
$("cancel-source").onclick = () => ($("source-form").hidden = true);
$("source-form").onsubmit = safely(async () => {
  const f = $("source-form"),
    source = Object.fromEntries(new FormData(f));
  for (const n of ["enabled", "allowHttp", "gateway"])
    source[n] = field(f, n).checked;
  source.interval = +source.interval;
  const index = state.configuration.sources.findIndex(
    (s) => s.id === source.id,
  );
  if (index < 0) state.configuration.sources.push(source);
  else
    state.configuration.sources[index] = {
      ...state.configuration.sources[index],
      ...source,
    };
  await save();
  f.hidden = true;
});
$("preferences-form").onsubmit = safely(async () => {
  const f = $("preferences-form"),
    data = Object.fromEntries(new FormData(f));
  for (const n of ["retry", "autoNext", "gatewayEnabled"])
    data[n] = field(f, n).checked;
  for (const n of ["initialBuffer", "resumeBuffer"]) data[n] = +data[n];
  state.configuration.settings = { ...state.configuration.settings, ...data };
  await save();
});
$("upload").onclick = safely(async () => {
  const f = $("playlist").files[0];
  if (!f) throw Error("Selecione uma playlist M3U");
  if (f.size > 64 * 1048576) throw Error("Limite de 64 MB");
  state = await api("upload", "POST", {
    name: f.name,
    content: await f.text(),
  });
  render();
  notice("Arquivo enviado. A TV importará o catálogo.");
});
$("wg-upload").onclick = safely(async () => {
  const f = $("wg-file").files[0];
  if (!f || f.size > 65536)
    throw Error("Selecione um arquivo .conf de até 64 KB");
  await api("vpn", "POST", { name: f.name, config: await f.text() });
  $("wg-file").value = "";
  await reload();
  notice("Perfil armazenado. Chave privada oculta.");
});
for (const [id, action, method] of [
  ["wg-connect", "connect", "POST"],
  ["wg-disconnect", "disconnect", "POST"],
  ["wg-delete", "vpn", "DELETE"],
])
  $(id).onclick = safely(async () => {
    const result = await api(action, method, {});
    await reload();
    notice(
      result.result
        ? "Estado real do gateway: " + (result.result.vpn || "não verificado")
        : "Perfil removido.",
    );
  });
