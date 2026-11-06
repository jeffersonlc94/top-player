try {
  var a = JSON.parse(localStorage.getItem("top-player:appearance") || "null");
  if (a && /^#[0-9a-f]{6}$/i.test(a.accent)) {
    document.documentElement.style.setProperty("--accent", a.accent);
    document.documentElement.dataset.theme = a.theme;
    document.documentElement.dataset.appearanceReady = "true";
  }
} catch (e) {}
