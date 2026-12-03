async function _checkLibraryFilters(page) {
  const base = new URL(page.url()).origin;
  if (!base.startsWith("http://127.0.0.1:"))
    throw new Error("Use a local fixture");
  const email = `filters-${Date.now()}@example.test`;
  const password = "FixtureLibrary2026!";
  const account = await page.request.post(`${base}/api/auth/register`, {
    data: { email, password, name: "Library fixture" },
  });
  const headers = {
    Authorization: `Bearer ${(await account.json()).access_token}`,
  };
  async function create(path, data) {
    const response = await page.request.post(`${base}/api/${path}`, {
      headers,
      data,
    });
    if (!response.ok()) throw new Error(`Fixture write failed for ${path}`);
    return response.json();
  }
  const tag = await create("tags", { name: "Work" });
  await create("notes", { title: "Tagged item", tagIds: [tag.id] });
  const one = await create("notes", { title: "First untagged" });
  const two = await create("notes", { title: "Second untagged" });
  await page.goto(`${base}/login`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Untagged", exact: true }).click();
  await page.getByRole("heading", { name: /Untagged/ }).waitFor();
  await page.getByText("First untagged", { exact: true }).waitFor();
  await page.getByText("Second untagged", { exact: true }).waitFor();
  await page
    .getByText("Tagged item", { exact: true })
    .waitFor({ state: "hidden" });
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select all" }).click();
  await page.getByRole("button", { name: "Background", exact: true }).click();
  await page.getByRole("radio", { name: "Green", exact: true }).click();
  await page
    .getByRole("button", { name: "Apply background", exact: true })
    .click();
  await page
    .getByText("Background updated on 2 notes", { exact: true })
    .first()
    .waitFor();
  // Focus comes back once the popover has finished closing.
  await page
    .getByRole("button", { name: "Background", exact: true })
    .and(page.locator(":focus"))
    .waitFor({ timeout: 5000 });
  await page.keyboard.press("Escape");
  await page
    .getByRole("link", { name: "New note", exact: true })
    .first()
    .click();
  await page.waitForURL(/\/notes\/new\?untagged=1$/);
  await page
    .getByRole("textbox", { name: "Title", exact: true })
    .fill("Third untagged");
  await page.waitForURL(/\/notes\/(?!new)[^/?]+\?untagged=1$/);
  for (const note of [one, two]) {
    const current = await (
      await page.request.get(`${base}/api/notes/${note.id}`, { headers })
    ).json();
    if (current.background !== "color_green")
      throw new Error(`Background missing on ${note.id}`);
  }
  await page.goto(`${base}/settings`);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Import notes" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "migration-fixture.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      [
        "---",
        'title: "Imported from Notesnook"',
        "created_at: 15-01-2025 09:30 AM",
        "updated_at: 20-10-2026 06:45 PM",
        "pinned: true",
        'tags: "Imported"',
        'color: "green"',
        "---",
        "# Imported from Notesnook",
        "",
        "[Escaped\\_label](<https://example.com/my_note>)",
      ].join("\n"),
    ),
  });
  await dialog
    .getByRole("button", { name: "Import 1 note", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Done", exact: true }).waitFor();
  const library = await (
    await page.request.get(`${base}/api/notes`, { headers })
  ).json();
  const imported = library.find(
    (note) => note.title === "Imported from Notesnook",
  );
  const createdAt = await page.evaluate(() =>
    new Date(2025, 0, 15, 9, 30).toISOString(),
  );
  if (
    !imported?.isPinned ||
    imported.tagIds.length !== 1 ||
    imported.background !== "color_green" ||
    imported.createdAt !== createdAt ||
    !imported.content.includes("Escaped_label") ||
    imported.content.includes("created_at")
  ) {
    throw new Error(
      `Notesnook fields were not saved: ${JSON.stringify(imported)}`,
    );
  }
  return {
    untagged: true,
    bulkBackground: true,
    newNoteKeepsFilter: true,
    notesnookImport: true,
  };
}
