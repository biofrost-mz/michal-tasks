// Společné kroky kontrol na stránce Moje úkoly.
export const radek = (page, name) => page.locator(".mu-page [data-task]", { hasText: name }).first();
export async function celyDetail(page, name) {
  await radek(page, name).locator(".mu-main, .mu-card-main").first().click();
  await page.getByRole("button", { name: /^(Celý|Otevřít celý) detail$/ }).click();
  const detail = page.getByRole("dialog", { name: /Detail úkolu:/ });
  await detail.waitFor();
  return detail;
}
export const cast = (detail, name) => detail.locator(".td-tabs").getByText(new RegExp("^" + name)).click();
export async function zobrazeni(page, name) {
  await page.locator(".mu-tools").waitFor();
  const tlacitko = page.locator(".mu-views").getByRole("button", { name, exact: true });
  if (await tlacitko.count()) return tlacitko.click();
  await page.locator(".mu-view").click();
  const okno = page.getByRole("dialog", { name: "Zobrazení" });
  await okno.getByRole("option", { name, exact: true }).click();
  await okno.waitFor({ state: "detached" });
}
