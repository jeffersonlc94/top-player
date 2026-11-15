import { expect, test } from "@playwright/test";

test("exibe hora e data no cabeçalho e salva a preferência", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-15T23:15:00-03:00"));
  await page.goto("/");
  const clock = page.locator(".header-clock");
  await expect(clock.locator("span").first()).toHaveText("23:15");
  await expect(clock.locator("span").last()).toHaveText("15/11/2026");
  const [hour, date] = await clock.locator("span").evaluateAll((fields) =>
    fields.map((field) => field.getBoundingClientRect().top),
  );
  expect(hour).toBe(date);
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Geral", exact: true }).click();
  await page.getByRole("combobox", { name: "Formato da hora" }).click();
  await page.getByRole("option", { name: "12 horas" }).click();
  await expect(clock.locator("span").first()).toHaveText(/11:15/);
  await page
    .getByRole("switch", { name: "Mostrar hora e data no cabeçalho" })
    .click();
  await expect(clock).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("navigation", { name: "Navegação principal" }),
  ).toBeVisible();
  await expect(clock).toHaveCount(0);
});

test("consulta e persiste o vencimento de uma lista M3U compatível", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-15T23:15:00-03:00"));
  await page.route("https://expiry.example/player_api.php?*", (route) =>
    route.fulfill({
      json: {
        user_info: {
          auth: 1,
          exp_date: String(Date.parse("2026-12-15T23:15:00-03:00") / 1000),
        },
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByText("Sua próxima sessão começa aqui")).toBeVisible();
  await page.evaluate(async () => {
    const { db } = await import("/src/database/db.ts" as string);
    const { useStore } = await import("/src/app/store.ts" as string);
    await db.sources.put({
      id: "expiry",
      name: "Minha lista",
      type: "m3u",
      kind: "live",
      url: "https://expiry.example/get.php?username=demo&password=demo",
      allowHttp: false,
      enabled: true,
      interval: 0,
      updated: Date.now(),
    });
    await useStore.getState().load();
  });
  await page
    .getByRole("button", { name: "⚙ Configurações", exact: true })
    .click();
  await page.getByRole("button", { name: "Listas IPTV", exact: true }).click();
  await expect(page.getByText("Vencimento não informado")).toBeVisible();
  await page.getByRole("button", { name: "Consultar vencimento" }).click();
  await expect(page.getByText("Vence em 15/12/2026")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { db } = await import("/src/database/db.ts" as string);
        return (await db.sources.get("expiry"))?.expiresAt;
      }),
    )
    .toBe(Date.parse("2026-12-15T23:15:00-03:00"));
});

test("Configurações cabe dentro do botão no menu lateral expandido", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "⚙ Configurações", exact: true });
  for (const width of [1920, 1280]) {
    await page.setViewportSize({ width, height: width === 1920 ? 1080 : 720 });
    await expect(button).toBeVisible();
    const inside = await button.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return element.getBoundingClientRect().right - range.getBoundingClientRect().right;
    });
    expect(inside).toBeGreaterThan(5);
  }
});
