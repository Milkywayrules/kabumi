import { type Ask, expect, january, looksRight, newHome, type Page, signedIn, test } from "./test.ts";

test.use({ locale: "id-ID", timezoneId: "Asia/Jakarta" });

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

/** Somebody writes down what was paid on a day, or that nobody remembers how much. */
const pay = (ask: Ask, home: string, thingId: string, happenedOn: string, amountIdr: number | null) =>
  ask("POST", `/homes/${home}/entries`, {
    clientId: crypto.randomUUID(),
    thingId,
    content: { kind: "payment", happenedOn, amountIdr },
  });

const motorbike = (ask: Ask, home: string) =>
  ask("POST", `/homes/${home}/things`, {
    clientId: crypto.randomUUID(),
    kind: "vehicle",
    template: "motorcycle",
    name: "Beat merah",
    schedules: [
      {
        clientId: crypto.randomUUID(),
        template: "vehicle-tax",
        title: "Pajak tahunan",
        rule: { mode: "fixed", anchorDate: "2027-01-16", everyN: 1, everyUnit: "year" },
        expectedIdr: 250_000,
      },
    ],
  });

test("a sold motorbike asks for nothing any more, keeps its history, and comes back", async ({ page }) => {
  const { ask } = await signedIn(page);
  const { home } = await newHome(ask, january);
  const bike = await motorbike(ask, home.id);
  await pay(ask, home.id, bike.id, "2026-12-20", 55_000);
  await pay(ask, home.id, bike.id, "2027-01-04", 35_000);
  await page.goto(`/things/${bike.id}`);
  await expect(button(page, "Sudah dijual atau dibuang")).toBeVisible();
  await looksRight(page);

  await button(page, "Sudah dijual atau dibuang").click();
  await expect(page.getByText("Beat merah masuk Arsip dan tidak diingatkan lagi.")).toBeVisible();
  // The database writes the moment, and its clock is the real one.
  await expect(page.getByText(/^Sejak .+ tidak diingatkan lagi\./)).toBeVisible();
  await expect(page.getByText("Total dibayar Rp 90.000, tahun ini Rp 35.000")).toBeVisible();
  await expect(page.getByText("Pajak tahunan")).toHaveCount(0);
  await expect(button(page, "Catat bensin atau kilometer")).toHaveCount(0);
  await looksRight(page);

  // A wrong press is taken back in the message.
  await button(page, "Batalkan").click();
  await expect(button(page, "Sudah dijual atau dibuang")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pajak tahunan" })).toBeVisible();

  // With the keyboard alone, and found again a year later in the archive.
  await button(page, "Sudah dijual atau dibuang").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Di Arsip" })).toBeVisible();
  await expect(title(page)).toBeFocused();
  await page.goto("/calendar?day=2027-01-16");
  await expect(page.getByText("Tidak ada yang jatuh tempo.")).toBeVisible();
  await page.goto("/things");
  await expect(row(page, "Beat merah")).toContainText("tidak diingatkan lagi");
  await page.getByRole("link", { name: "Beat merah" }).click();
  await button(page, "Ubah Beat merah").click();
  await page.getByLabel("Nama").fill("Beat lama");
  await button(page, "Simpan").click();
  await expect(title(page)).toHaveText("Beat lama");
  await button(page, "Pakai lagi").click();
  await expect(page.getByText("Beat lama dipakai lagi, dan pengingatnya jalan lagi.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pajak tahunan" })).toBeVisible();
});

test("what was paid, for each year, thing and month", async ({ page }) => {
  const { ask } = await signedIn(page);
  const { home, things } = await newHome(ask, january);
  const [water, power, internet] = things.map(({ id }) => id) as [string, string, string];
  const bike = await motorbike(ask, home.id);
  await pay(ask, home.id, power, "2026-11-20", 400_000);
  await pay(ask, home.id, power, "2026-12-20", 500_000);
  await pay(ask, home.id, water, "2026-12-10", 99_000);
  await pay(ask, home.id, water, "2026-11-10", null);
  await pay(ask, home.id, bike.id, "2026-12-01", 1_000);
  await pay(ask, home.id, internet, "2027-01-05", 385_000);
  await ask("POST", `/homes/${home.id}/things/${bike.id}/archive`, { version: 1, archived: true });
  // What only this person sees counts for them, and says so.
  const mine = await ask("POST", "/private-space", { timeZone: "Asia/Jakarta" });
  const own = await ask("POST", `/homes/${mine.id}/things`, {
    clientId: crypto.randomUUID(),
    kind: "utility",
    name: "Arisan",
    schedules: [],
  });
  await pay(ask, mine.id, own.id, "2026-12-15", 100_000);

  await page.goto("/things");
  await page.getByRole("link", { name: "Lihat yang sudah dibayar" }).click();
  await expect(title(page)).toHaveText("Pengeluaran");
  await expect(page.getByRole("heading", { name: "Dibayar tahun ini" })).toBeVisible();
  await expect(row(page, "Internet").last()).toContainText("100% dari total");
  await looksRight(page);
  await expect(button(page, "Tahun berikutnya")).toHaveAttribute("aria-disabled", "true");

  await button(page, "Tahun sebelumnya").click();
  await expect(page.getByRole("heading", { name: "Dibayar sepanjang 2026" })).toBeVisible();
  await expect(page.getByText("Rp 1.100.000")).toBeVisible();
  await expect(page.getByText("Termasuk Rp 100.000 yang hanya kamu yang lihat.")).toBeVisible();
  await expect(
    page.getByText("Belum ikut dihitung karena tidak ada jumlahnya: 1 pembayaran Air."),
  ).toBeVisible();
  await expect(row(page, "Desember")).toContainText("Rp 700.000");
  await expect(row(page, "November")).toContainText("Rp 400.000");
  await expect(row(page, "Beat merah").last()).toContainText("kurang dari 1%, di Arsip");
  await expect(row(page, "Arisan").last()).toContainText("Hanya kamu yang lihat");
  await looksRight(page);

  await button(page, "Tahun sebelumnya").click();
  await expect(page.getByText("Belum ada pembayaran yang dicatat di 2025.")).toBeVisible();
  await looksRight(page);

  await page.goto("/things/costs?year=2026");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await looksRight(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await page.getByRole("link", { name: "Listrik" }).click();
  await expect(page.getByText("Total dibayar Rp 900.000")).toBeVisible();
});

test("something free costs nothing, and something without an amount is not called free", async ({ page }) => {
  const { ask } = await signedIn(page);
  const { home, things } = await newHome(ask, january);
  await pay(ask, home.id, things[0]!.id, "2026-12-10", null);
  await pay(ask, home.id, things[1]!.id, "2027-01-10", 0);
  await page.goto("/things/costs");
  await expect(row(page, "Januari")).toContainText("Rp 0");
  await expect(row(page, "Listrik").last()).toContainText("Rp 0");
  await button(page, "Tahun sebelumnya").click();
  await expect(row(page, "Desember")).toContainText("Jumlah tidak dicatat");
  await expect(page.getByRole("heading", { name: "Dibayar sepanjang 2026" })).toHaveCount(0);
  await looksRight(page);
  await page.goto("/things/costs?year=2000");
  await expect(button(page, "Tahun sebelumnya")).toHaveAttribute("aria-disabled", "true");
});

test("a thing says whom it is for", async ({ page }) => {
  const { ask } = await signedIn(page);
  const { things } = await newHome(ask, january);
  await page.goto(`/things/${things[2]!.id}`);
  await button(page, "Ubah").click();
  await page.getByLabel("Untuk siapa?").fill("Ibu");
  await looksRight(page);
  await button(page, "Simpan").click();
  await expect(page.getByText("Untuk Ibu")).toBeVisible();
  await button(page, "Ubah").click();
  await page.getByLabel("Untuk siapa?").fill("");
  await button(page, "Simpan").click();
  await expect(page.getByText("Untuk Ibu")).toHaveCount(0);
  // The message of the first change is still there too.
  await button(page, "Batalkan").last().click();
  await expect(page.getByText("Untuk Ibu")).toBeVisible();
});
