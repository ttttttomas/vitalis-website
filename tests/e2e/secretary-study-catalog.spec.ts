import {expect, test, type Page} from "@playwright/test";

async function mockCatalog(page: Page, role: "admin" | "secretary" | "professional") {
  let name = "Audiometría";
  let requiresReport = true;
  const writes: string[] = [];
  await page.route("http://127.0.0.1:8000/**", async (route) => {
    const {pathname} = new URL(route.request().url());
    const method = route.request().method();
    const headers = {
      "access-control-allow-origin": "http://127.0.0.1:3107",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
    };
    if (method === "OPTIONS") return route.fulfill({status: 204, headers});
    let json: unknown = {};
    if (pathname === "/verify-token") json = {valid: true};
    else if (pathname === "/me") json = {user: {
      id: "user-test", first_name: "Test", last_name: "Vitalis", role, is_active: true,
    }, profile: {}};
    else if (pathname === "/studies/admin/get_study_categories") {
      json = {studies_categories: [{id: "a", name, requires_report: requiresReport, url_image: ""}]};
    } else if (pathname === "/studies/admin/update_study_category/a" && method === "PUT") {
      const body = route.request().postData() ?? "";
      expect(body).toContain("Audiometría modificada");
      expect(body).toContain("false");
      name = "Audiometría modificada";
      requiresReport = false;
      writes.push("update");
      json = {study_id: "a", detail: "Study updated successfully"};
    } else if (pathname === "/studies/admin/create_study_category" && method === "POST") {
      expect(route.request().postData()).toContain("Estudio nuevo");
      writes.push("create");
      json = {study_id: "b", detail: "Study created successfully"};
    } else if (method === "DELETE") writes.push("delete");
    return route.fulfill({status: 200, headers, json});
  });
  page.on("dialog", (dialog) => void dialog.accept());
  return writes;
}

test("secretary can create and edit categories, but cannot delete them", async ({page}) => {
  const writes = await mockCatalog(page, "secretary");
  await page.goto("/system/estudios");
  await expect(page.getByRole("link", {name: "Estudios", exact: true})).toBeVisible();
  await expect(page.getByRole("link", {name: /Agregar estudio/})).toBeVisible();
  await expect(page.getByRole("button", {name: /Eliminar/})).toHaveCount(0);
  await page.getByRole("button", {name: "Modificar", exact: true}).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre del estudio").fill("Audiometría modificada");
  await dialog.getByLabel("Exigir informe para confirmar este estudio").uncheck();
  await dialog.getByRole("button", {name: "Guardar cambios"}).click();
  await expect(page.getByText("Audiometría modificada", {exact: true}).and(page.locator(":visible"))).toBeVisible();
  await page.getByRole("link", {name: /Agregar estudio/}).click();
  await page.getByLabel("Nombre del estudio").fill("Estudio nuevo");
  await page.getByLabel("Imagen del estudio").setInputFiles({
    name: "test.png", mimeType: "image/png", buffer: Buffer.from("test image"),
  });
  await page.getByRole("button", {name: "Agregar", exact: true}).click();
  await expect(page).toHaveURL(/\/system\/estudios$/);
  expect(writes).toEqual(["update", "create"]);
});

test("admin retains delete action", async ({page}) => {
  await mockCatalog(page, "admin");
  await page.goto("/system/estudios");
  await expect(page.getByRole("button", {name: "Eliminar Audiometría"})).toBeVisible();
});

test("professional cannot open catalogue management routes directly", async ({page}) => {
  await mockCatalog(page, "professional");
  for (const path of ["/system/estudios", "/system/estudios/add"]) {
    await page.goto(path);
    await expect(page.getByRole("alert")).toHaveText("No tenés permiso para acceder a esta sección.");
    await expect(page.getByRole("button", {name: "Modificar", exact: true})).toHaveCount(0);
    await expect(page.getByRole("link", {name: /Agregar estudio/})).toHaveCount(0);
  }
});
