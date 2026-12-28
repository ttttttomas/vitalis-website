import {expect, test, type Page} from "@playwright/test";

const category = (id: string, name: string, requires_report = true) => ({id, name, requires_report, url_image: ""});

async function mockCatalog(page: Page) {
  await page.context().addCookies([{name: "Authorization", value: "test-session", url: "http://127.0.0.1:3107"}]);
  let items = [category("a", "Audiometrías", false), category("b", "Estudio nuevo"),
    category("c", "Ergometrías", false), category("d", "Ergometrías", true)];
  let unavailable = false;
  await page.route("http://127.0.0.1:8000/**", async route => {
    const {pathname} = new URL(route.request().url());
    const headers = {
      "access-control-allow-origin": "http://127.0.0.1:3107",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    };
    if (route.request().method() === "OPTIONS") return route.fulfill({status: 204, headers});
    let json: unknown = {};
    if (pathname === "/verify-token") json = {valid: true};
    else if (pathname === "/me") json = {user: {id: "professional", first_name: "Test", last_name: "Vitalis", role: "professional", is_active: true}, profile: {}};
    else if (pathname === "/patients/getPatients") json = [
      {id: "p1", first_name: "Paciente", last_name: "Particular", dni: "12345678", company_id: null},
      {id: "p2", first_name: "Paciente", last_name: "Empresa", dni: "87654321", company_id: "company-a"},
    ];
    else if (pathname === "/companies/") json = {companies: [
      {id: "company-a", name: "Empresa de prueba", responsable_name: "María Pérez"},
      {id: "company-b", name: "Compañía Norte", responsable_name: "Juan Gómez"},
      {id: "company-c", name: "Agrícola Central", responsable_name: null},
    ]};
    else if (pathname === "/studies/admin/get_study_categories") {
      if (unavailable) return route.fulfill({status: 503, headers, json: {detail: "Test catalog unavailable"}});
      json = {studies_categories: items};
    }
    return route.fulfill({status: 200, headers, json});
  });
  return {
    replace: (newItems: typeof items) => { items = newItems; },
    setUnavailable: (value: boolean) => { unavailable = value; },
  };
}

async function openParticular(page: Page) {
  await page.goto("/system/estudios-profesional");
  await page.getByRole("button", {name: "Particular", exact: true}).click();
  await page.getByRole("heading", {name: "Paciente Particular", exact: true}).click();
}

test("professional uses the current admin catalog for individuals and company employees", async ({page}) => {
  const mock = await mockCatalog(page);
  await openParticular(page);
  const select = page.getByRole("combobox", {name: "Estudio realizado"});
  const configured = select.locator('optgroup[label="Estudios configurados por administración"] option');
  await expect(configured).toHaveCount(3);
  await expect(configured).toHaveText(["Audiometrías", "Ergometrías (revisar informe en administración)", "Estudio nuevo"]);
  await expect(select.locator('option[value="Ergometrías"]')).toBeDisabled();
  await expect(select.locator('option[value="Audiometria"]')).toHaveCount(0);
  await expect(select.locator('option[value="Radiografia"]')).toHaveCount(0);
  await expect(select.locator('optgroup[label="Documentos especiales (PDF)"] option')).toHaveCount(2);
  await select.selectOption("Estudio nuevo");
  await expect(page.getByRole("button", {name: "Subir", exact: true})).toBeEnabled();
  await page.getByRole("button", {name: "Cancelar", exact: true}).click();

  mock.replace([category("e", "Estudio renombrado"), category("c", "Ergometrías (sin informe)", false), category("d", "Ergometrías", true)]);
  await page.getByRole("heading", {name: "Paciente Particular", exact: true}).click();
  await expect(configured).toHaveText(["Ergometrías", "Ergometrías (sin informe)", "Estudio renombrado"]);
  await expect(select.locator('option[value="Ergometrías"]')).toBeEnabled();
  await expect(select.locator('option[value="Ergometrías (sin informe)"]')).toBeEnabled();
  await expect(select.locator('option[value="Audiometrías"]')).toHaveCount(0);
  await page.getByRole("button", {name: "Cancelar", exact: true}).click();
  await page.getByRole("button", {name: "Volver", exact: true}).click();
  await page.getByRole("button", {name: "Empresa", exact: true}).click();
  await page.getByRole("heading", {name: "Empresa de prueba", exact: true}).click();
  await page.getByRole("heading", {name: "Paciente Empresa", exact: true}).click();
  await expect(configured).toHaveText(["Ergometrías", "Ergometrías (sin informe)", "Estudio renombrado"]);
});

test("catalog failure blocks the upload and retry fetches the live catalog", async ({page}) => {
  const mock = await mockCatalog(page);
  mock.setUnavailable(true);
  await openParticular(page);
  const select = page.getByRole("combobox", {name: "Estudio realizado"});
  await expect(page.getByText("No se pudo cargar el catálogo de estudios. Intentá nuevamente.", {exact:true})).toBeVisible();
  await expect(select).toBeDisabled();
  await expect(select.locator("option")).toHaveCount(1);
  await expect(page.getByRole("button", {name: "Subir", exact: true})).toBeDisabled();
  mock.replace([category("x", "Estudio actualizado")]);
  mock.setUnavailable(false);
  await page.getByRole("button", {name: "Reintentar", exact: true}).click();
  await expect(select.locator('optgroup[label="Estudios configurados por administración"] option')).toHaveText(["Estudio actualizado"]);
  await expect(select).toBeEnabled();
});

test("professional filters companies by name or responsible and preserves the search when returning", async ({page}) => {
  await mockCatalog(page);
  await page.goto("/system/estudios-profesional");
  await page.getByRole("button", {name: "Empresa", exact: true}).click();

  const search = page.getByRole("searchbox", {name: "Buscar por empresa o responsable"});
  const companyA = page.getByRole("heading", {name: "Empresa de prueba", exact: true});
  const companyB = page.getByRole("heading", {name: "Compañía Norte", exact: true});
  const companyC = page.getByRole("heading", {name: "Agrícola Central", exact: true});
  await expect(companyA).toBeVisible();
  await expect(companyB).toBeVisible();
  await expect(companyC).toBeVisible();

  await search.fill("COMPANIA");
  await expect(companyB).toBeVisible();
  await expect(companyA).toHaveCount(0);
  await expect(companyC).toHaveCount(0);

  await search.fill("perez maria");
  await expect(companyA).toBeVisible();
  await expect(companyB).toHaveCount(0);

  await search.fill("empresa maria");
  await companyA.click();
  await expect(page.getByRole("heading", {name: "Paciente Empresa", exact: true})).toBeVisible();
  await expect(page.getByRole("heading", {name: "Paciente Particular", exact: true})).toHaveCount(0);
  await page.getByRole("button", {name: "Volver", exact: true}).click();
  await expect(search).toHaveValue("empresa maria");
  await expect(companyA).toBeVisible();

  await search.fill("sin coincidencias");
  await expect(page.getByRole("status").filter({hasText: "No hay empresas que coincidan con la búsqueda."})).toBeVisible();
  await expect(companyA).toHaveCount(0);

  await search.clear();
  await expect(companyA).toBeVisible();
  await expect(companyB).toBeVisible();
  await expect(companyC).toBeVisible();
});
