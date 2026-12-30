import { createECDH, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { telegramText } from "@app/contract";
import { afterAll, expect, test, vi } from "vitest";
import { openPool } from "../src/db/pool.ts";
import { openDownloads } from "../src/downloads/make.ts";
import { emptyBins, eraseAccounts, eraseHomes } from "../src/erase.ts";
import { forgetUploads } from "../src/files/uploads.ts";
import { openapiFile } from "../src/http/openapi.ts";
import { tools } from "../src/mcp/tools.ts";
import { planEverySchedule } from "../src/reminders/dates.ts";
import { openSigner } from "../src/reminders/stop-link.ts";
import { planSummaries, type Sending, sendSummaries, sendToBrowsers } from "../src/reminders/summaries.ts";
import { tidy } from "../src/tidy.ts";
import { standInBot } from "./app.ts";
import { type Browser, idOf, newApp, publicUrl, uuid } from "./client.ts";
import { programsOf } from "./program.ts";
import { query } from "./postgres.ts";

// Everything that anybody prints, also a package that does not know our log.
const lines: string[] = [];
const keep = (...said: unknown[]) => (lines.push(said.map(String).join(" ")), true);
for (const stream of [process.stdout, process.stderr]) vi.spyOn(stream, "write").mockImplementation(keep);
for (const how of ["log", "info", "warn", "error", "debug"] as const)
  vi.spyOn(console, how).mockImplementation((...said) => void keep(...said));

/** Stands in every name, note, title, address and file name. */
const word = "Zebra";
const amount = 73_195_527;
const plate = "Z 7319 QX";
const network = "10.73.19.55";
/** What nobody may read in a log, with the codes and keys that come up on the way. */
const marks = [word, String(amount), "73.195.527", plate, network];

const aiApp = "https://zebra.example/app.json";
const aiReturn = "https://zebra.example/back";
const asAiApp = {
  client_id: aiApp,
  redirect_uri: aiReturn,
  scope: "read write",
  resource: `${publicUrl}/mcp`,
};
const { bot, calls } = standInBot();
const { app, files, mails, finished, newBrowser, letIn, adminUrl, urls } = await newApp({
  now: () => new Date("2027-01-10T03:00:00Z"),
  bot,
  getDescription: async () =>
    Response.json({
      client_id: aiApp,
      client_name: word,
      redirect_uris: [aiReturn],
      token_endpoint_auth_method: "none",
    }),
});
const worker = openPool(urls.app_worker, "test worker");
afterAll(() => worker.end());
const sql = (text: string) => query(adminUrl, text);
const { newProgram, connect } = programsOf(app);

/**
 * While it is on, the database refuses to add, change or delete a row and repeats all of it in its error. Not in
 * the two tables that come before the work, because a command that stops there has not touched what somebody typed.
 * A sequence for each table remembers that it broke, also when all else is rolled back.
 */
await sql(`
  create table public.breaks (on_now boolean);
  insert into public.breaks values (false);
  create schema broke;
  create function public.break_it() returns trigger language plpgsql security definer set search_path = '' as $$
  begin
    if (select on_now from public.breaks) then
      perform nextval(format('broke.%I', tg_table_name));
      raise exception '${word} % %', tg_table_name, to_jsonb(coalesce(new, old)) using detail = '${word} ${amount}';
    end if;
    return coalesce(new, old);
  end $$;
  do $$ declare t record; begin
    for t in select schemaname, tablename from pg_tables where schemaname in ('app', 'auth')
      and tablename not in ('rate_limit', 'telegram_update') loop
      execute format('create sequence broke.%I', t.tablename);
      execute format('create trigger a_break before insert or update or delete on %I.%I for each row execute function public.break_it()', t.schemaname, t.tablename);
    end loop;
  end $$`);
async function whileBroken<T>(work: () => Promise<T>): Promise<T> {
  await sql("update public.breaks set on_now = true");
  try {
    return await work();
  } finally {
    await finished();
    await sql("update public.breaks set on_now = false; delete from app.rate_limit");
  }
}

const document = JSON.parse(await readFile(openapiFile, "utf8")) as {
  paths: Record<string, Record<string, { operationId: string }>>;
};
const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, { operationId }]) => ({
    name: operationId,
    method: method.toUpperCase(),
    path,
    pattern: new RegExp(`^${path.replaceAll(/\{\w+\}/g, "[^/]+")}$`),
  })),
);
const worked = new Set<string>();
let broke = 0;

type Send = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: any }>; // oxlint-disable-line typescript/no-explicit-any
/** Sends a command that writes three times: with something wrong in it, to a database that breaks, and as it should be. */
const thrice = (send: Send) => async (method: string, path: string, body?: unknown) => {
  const { name } =
    operations.find((one) => one.method === method && one.pattern.test(`/api/v1${path.split("?")[0]}`)) ?? {};
  if (!name) throw new Error(`The contract does not know ${method} ${path}`);
  const [field] = Object.keys(body ?? {});
  if (field) {
    const refused = await send(method, path, { ...(body as object), [field]: { [word]: word } });
    expect(refused.status, name).toBe(400);
  }
  if (method !== "GET" && (await whileBroken(() => send(method, path, body))).status === 500) broke++;
  const answer = await send(method, path, body);
  if (answer.status >= 300) throw new Error(`${name}: ${answer.status} ${JSON.stringify(answer.body)}`);
  worked.add(name);
  return answer.body;
};
const as = (who: Browser) => thrice((method, path, body) => who.send(method, `/api/v1${path}`, body));
const cookies = (who: Browser) => [...who.cookies].map(([name, value]) => `${name}=${value}`).join("; ");

async function newPerson(name: string) {
  const browser = newBrowser();
  browser.network = network;
  const email = `${word}.${name}@example.com`.toLowerCase();
  const ask = as(browser);
  await ask("POST", "/sign-in/code", { email, locale: "id" });
  await finished();
  const code = await browser.codeFor(email);
  marks.push(code);
  await ask("POST", "/sign-in", { code });
  await ask("PATCH", "/me", { name: `${word} ${name}` });
  marks.push(...browser.cookies.values());
  return { browser, email, ask, id: await idOf(browser) };
}

const monthly = { mode: "fixed", anchorDate: "2027-01-20", everyN: 1, everyUnit: "month" };
const newThing = (name = word) => ({
  clientId: uuid(),
  kind: "vehicle",
  name,
  forWhom: word,
  note: word,
  details: { plate, province: "ID-JB", brand: word, room: word, boughtOn: "2026-01-01" },
  schedules: [{ clientId: uuid(), title: word, rule: monthly, expectedIdr: amount }],
});
const pdf = Buffer.from("%PDF-1.7\n%%EOF\n");

test("no command writes what people typed into a log, also when the database repeats it", async () => {
  const [sari, bagas] = [await newPerson("sari"), await newPerson("bagas")];
  const { ask } = sari;
  await ask("GET", "/me");
  const home = await ask("POST", "/homes", { name: word, timeZone: "Asia/Jakarta" });
  const at = `/homes/${home.id}`;
  await ask("PATCH", at, { version: home.version, name: `${word} 2` });
  const space = await ask("POST", "/private-space", { timeZone: "Asia/Jakarta" });
  await ask("GET", "/homes");

  // Who lives there.
  const unused = await ask("POST", `${at}/invitations`);
  await ask("POST", `${at}/invitations/${unused.id}/revoke`);
  const { token } = await ask("POST", `${at}/invitations`);
  marks.push(token, unused.token);
  await ask("GET", `${at}/invitations`);
  await bagas.ask("POST", "/invitations/look", { token });
  await bagas.ask("POST", "/invitations/accept", { token });
  await ask("POST", `${at}/members/${bagas.id}/approve`);
  await bagas.ask("PATCH", `${at}/members/${bagas.id}`, { muted: false });
  await ask("GET", `${at}/members`);

  // What they take care of.
  const thing = await ask("POST", `${at}/things`, newThing());
  await ask("GET", `${at}/things`);
  const changed = await ask("PATCH", `${at}/things/${thing.id}`, { version: 1, note: `${word} 2` });
  for (const archived of [true, false]) {
    const { version } = await ask("GET", `${at}/things/${thing.id}`);
    await ask("POST", `${at}/things/${thing.id}/archive`, { version, archived });
  }
  expect(changed.note).toBe(`${word} 2`);
  const schedule = await ask("POST", `${at}/things/${thing.id}/schedules`, {
    clientId: uuid(),
    title: word,
    rule: { mode: "once", anchorDate: "2027-01-12" },
    expectedIdr: amount,
  });
  await ask("PATCH", `${at}/schedules/${schedule.id}`, { version: schedule.version, title: `${word} 3` });
  await ask("GET", `${at}/overview`);
  const dates = async () =>
    (await ask("GET", `${at}/occurrences?from=2027-01-01&to=2027-03-31&status=open`)).items;
  const [once, first] = await dates();
  await ask("PATCH", `${at}/occurrences/${once.id}`, { version: once.version, billedIdr: amount });
  const { entry } = await ask("POST", `${at}/occurrences/${first.id}/done`, {
    clientId: uuid(),
    version: first.version,
    settledOn: "2027-01-10",
    payment: { amountIdr: amount, paidBy: bagas.id, note: word },
  });
  const [, second] = await dates();
  await ask("POST", `${at}/occurrences/${second.id}/skip`, { version: second.version });
  const note = await ask("POST", `${at}/entries`, {
    clientId: uuid(),
    thingId: thing.id,
    content: { kind: "note", happenedOn: "2027-01-09", note: word },
  });
  await ask("PATCH", `${at}/entries/${note.id}`, { version: note.version, content: { note: `${word} 4` } });
  await ask("GET", `${at}/entries?thingId=${thing.id}`);
  await ask("GET", `${at}/costs?from=2027-01-01&to=2027-12-31&by=thing`);

  // Proofs. Their bytes are not JSON.
  const file = await ask("POST", `${at}/files`, {
    of: { type: "entry", id: entry.id },
    name: `${word}.pdf`,
    mediaType: "application/pdf",
    bytes: pdf.length,
  });
  const inBytes = thrice(async (method, path) => {
    const answer = await app.request(`/api/v1${path}`, {
      method,
      headers: { Origin: publicUrl, Cookie: cookies(sari.browser), "Content-Length": String(pdf.length) },
      ...(method === "POST" && { body: new Uint8Array(pdf) }),
    });
    await answer.arrayBuffer();
    return { status: answer.status, body: null };
  });
  await inBytes("POST", `${at}/files/${file.id}/content`);
  await inBytes("GET", `${at}/files/${file.id}/content`);
  await ask("GET", `${at}/files?thingId=${thing.id}`);

  // One that never arrives.
  await ask("POST", `${at}/files`, {
    of: { type: "entry", id: entry.id },
    name: `${word}.pdf`,
    mediaType: "application/pdf",
    bytes: pdf.length,
  });

  // Into the bin, out of it, and gone.
  const gone = await ask("POST", `${at}/things`, newThing(`${word} 5`));
  const paper = await ask("POST", `${at}/files`, {
    of: { type: "thing", id: gone.id },
    name: `${word}.pdf`,
    mediaType: "application/pdf",
    bytes: pdf.length,
  });
  await inBytes("POST", `${at}/files/${paper.id}/content`);
  const paid = await ask("POST", `${at}/entries`, {
    clientId: uuid(),
    thingId: gone.id,
    content: { kind: "payment", happenedOn: "2027-01-09", amountIdr: amount, note: word },
  });
  for (const step of ["delete", "restore", "delete"]) await ask("POST", `${at}/files/${paper.id}/${step}`);
  await ask("POST", `${at}/files/${paper.id}/erase`);
  for (const [kind, { id, version }] of [
    ["entries", paid],
    ["schedules", gone.schedules[0]],
    ["things", gone],
  ] as const) {
    await ask("POST", `${at}/${kind}/${id}/delete`, { version });
    await ask("POST", `${at}/${kind}/${id}/restore`, { version: version + 1 });
    await ask("POST", `${at}/${kind}/${id}/delete`, { version: version + 2 });
    await ask("GET", `${at}/bin`);
    await ask("POST", `${at}/${kind}/${id}/erase`);
  }
  await ask("POST", `${at}/things`, newThing(`${word} 6`));
  const { items: changes } = await ask("GET", `${at}/history`);
  await ask("POST", `${at}/history/${changes[0].id}/undo`);

  // Between two homes.
  const own = `/homes/${space.id}`;
  const mine = await ask("POST", `${own}/things`, newThing(`${word} 7`));
  await ask("POST", `${own}/things/${mine.id}/share`, { keep: "everything", version: 1, to: home.id });
  await ask("POST", `${at}/things/${mine.id}/copy`, { clientId: uuid() });
  const other = await ask("POST", `${at}/copy`, { clientId: uuid(), name: word, thingIds: [thing.id] });

  // Programs.
  const { request } = await newProgram().ask(sari.browser, asAiApp);
  await ask("POST", "/connections/look", { request });
  await ask("POST", "/connections/refuse", { request });
  const again = await newProgram().ask(sari.browser);
  await ask("POST", "/connections", { request: again.request, homeId: home.id, canWrite: true });
  const program = await connect(sari.browser, home.id);
  marks.push(program.keys.access_token, program.keys.refresh_token);
  const byProgram = thrice(program.call);
  await byProgram("GET", "/connection");
  for (const answer of ["confirm", "refuse"]) {
    const { version } = await ask("GET", `${at}/things/${mine.id}`).catch(() => thing);
    const target =
      answer === "confirm" ? { id: mine.id, version } : await ask("GET", `${at}/things/${thing.id}`);
    const targets = [{ type: "things", id: target.id, version: target.version }];
    const asked = await byProgram("POST", `${at}/deletion-requests`, {
      clientId: uuid(),
      targets,
      reason: word,
    });
    await ask("GET", `${at}/deletion-requests/${asked.id}`);
    await ask("POST", `${at}/deletion-requests/${asked.id}/${answer}`);
  }
  await ask("GET", "/connections");
  await ask("POST", `/connections/${program.id}/off`);

  await useEveryTool(sari.browser, home.id);

  // Ways to reach somebody.
  const keys = createECDH("prime256v1");
  keys.generateKeys();
  const [key, secret] = [keys.getPublicKey("base64url"), randomBytes(16).toString("base64url")];
  marks.push(key, secret);
  const push = await ask("POST", "/channels", {
    address: `https://fcm.googleapis.com/fcm/send/${word}`,
    key,
    secret,
  });
  await ask("POST", `/channels/${push.id}/test`);
  const link = await ask("POST", "/channels/telegram-link", { agreed: telegramText });
  const start = new URL(link.address).searchParams.get("start")!;
  marks.push(start);
  await inTelegram({ data: `link ${start}` });
  await inTelegram({ text: word });
  const { items: channels } = await ask("GET", "/channels");
  const email = channels.find(({ kind }: { kind: string }) => kind === "email");
  await ask("PATCH", `/channels/${email.id}`, { on: true });

  await remind();
  const buttons = calls.flatMap(({ body }) => body.reply_markup?.inline_keyboard.flat() ?? []);
  expect(buttons.length).toBeGreaterThan(0);
  for (const { callback_data: data } of buttons) await inTelegram({ data });

  const [message] = (await ask("GET", "/messages")).items;
  await ask("POST", `/messages/${message.id}/read`);
  await ask("GET", "/notices");
  await ask("POST", `/channels/${push.id}/disconnect`);
  const stop = await (await openSigner(worker))(sari.id, email.id);
  marks.push(stop);
  await ask("POST", `/mail/unsubscribe?token=${encodeURIComponent(stop)}`);

  // Copies to take along.
  await ask("POST", `${at}/downloads`);
  const broken = openDownloads(worker, { ...files, putStream: () => Promise.reject(new Error(word)) });
  await broken.make();
  await sql("update app.export set try_at = now()");
  await whileBroken(() =>
    openDownloads(worker, files)
      .make()
      .catch(() => undefined),
  );
  await openDownloads(worker, files).make();
  const [copy] = (await ask("GET", "/downloads")).items;
  await ask("GET", `/downloads/${copy.id}/link`);
  await inBytes("GET", `/downloads/${copy.id}/file`);

  // An owner who is away, and one who comes back.
  await sql(`update app.person_setting set last_active_at = now() - interval '100 days' where person_id = '${sari.id}';
    update app.membership set joined_at = now() - interval '100 days', owner_since = now() - interval '100 days'`);
  await bagas.ask("GET", `${at}/claim`);
  await bagas.ask("POST", `${at}/claim`);
  await bagas.ask("POST", `${at}/claim/cancel`);
  await sql(`delete from app.ownership_claim;
    insert into app.ownership_claim (household_id, claimant_id, ready_at) values ('${home.id}', '${bagas.id}', now())`);
  await whileBroken(() => worker.query("select app.finish_claims()").catch(() => undefined));
  await worker.query("select app.finish_claims()");
  await whileBroken(() => worker.query("select app.remind_of_claims()").catch(() => undefined));
  await worker.query("select app.remind_of_claims()");
  await ask("POST", `${at}/claim/take-back`);

  // The end.
  await ask("POST", `/homes/${other.id}/close`, { atOnce: false });
  await ask("POST", `/homes/${other.id}/reopen`);
  await letIn(other.id, bagas.id);
  await bagas.ask("POST", `/homes/${other.id}/members/${bagas.id}/leave`);
  await finished();
  mails.length = 0; // those without a code
  await ask("POST", "/me/code");
  await finished();
  const code = await sari.browser.codeFor(sari.email);
  marks.push(code);
  await ask("POST", "/me/prove", { code });
  const laptop = await newBrowser().signIn(sari.email);
  marks.push(...laptop.cookies.values());
  const { items: devices } = await ask("GET", "/devices");
  await ask("POST", `/devices/${devices.find((one: { isThis: boolean }) => !one.isThis).id}/off`);
  await as(await newBrowser().signIn(sari.email))("POST", "/sign-out");
  await bagas.ask("GET", "/me/delete");
  await bagas.ask("POST", "/me/delete");
  await ask("POST", "/devices/all-off");
  expect((await laptop.send("GET", "/api/v1/me")).status).toBe(401);
  await sql(`update app.household set deleted_at = now(), erase_after = now() - interval '2 minutes' where id = '${other.id}';
    update app.file set created_at = now() - interval '2 days' where status = 'waiting';
    update app.export set expires_at = now() - interval '1 day'`);
  const clear = () => openDownloads(worker, files).clear();
  for (let i = 0; i < 2; i++) {
    for (const end of [emptyBins, eraseHomes, eraseAccounts, forgetUploads, clear, tidy]) {
      await whileBroken(() => end(worker, files).catch(() => undefined));
      await end(worker, files);
    }
    await sql("update app.journal set copied_at = now()");
  }

  expect((await app.request("/api/health")).status).toBe(200);
  worked.add("getHealth");
  // A new command has to come by here too.
  expect(operations.map(({ name }) => name).filter((name) => !worked.has(name))).toEqual([]);
  expect(broke).toBeGreaterThan(50);
  // It broke where the words are, and not only at something on the way there.
  const tables = await query(
    adminUrl,
    "select sequencename as name from pg_sequences where schemaname = 'broke' and last_value is not null",
  );
  expect(tables.map(({ name }) => name)).toEqual(
    expect.arrayContaining(
      "household thing schedule occurrence entry file person channel delivery invitation deletion_request export".split(
        " ",
      ),
    ),
  );
  // Each of these says that something broke, so a line that repeats the error would stand here.
  for (const said of [
    "telegram update failed",
    "a schedule cannot be planned",
    "something in the bin stays",
    "a closed home stays",
    "an ended account stays",
    "an old upload stays",
    "an old download stays",
  ])
    expect(lines.join("\n")).toContain(said);
  expect(lines.length).toBeGreaterThan(300);
  expect(lines.filter((line) => line.includes('"request failed"')).length).toBeGreaterThan(50);
  expect(lines.filter((line) => marks.some((mark) => holds(line, mark)))).toEqual([]);
});

/** The six digits of a code can stand in a random id by chance, so there they count only on their own. */
const holds = (line: string, mark: string) =>
  /^\d{6}$/.test(mark)
    ? new RegExp(`(?<![0-9a-f])${mark}(?![0-9a-f])`).test(line)
    : line.toLowerCase().includes(mark.toLowerCase());

/** An AI app calls every tool. */
async function useEveryTool(browser: Browser, homeId: string) {
  const program = newProgram();
  const { request } = await program.ask(browser, asAiApp);
  const { body } = await browser.send("POST", "/api/v1/connections", { request, homeId, canWrite: true });
  const code = new URL(body.url).searchParams.get("code")!;
  const { body: keys } = await program.redeem(code, asAiApp);
  marks.push(code, keys.access_token);
  const used = new Set<string>();
  const call = async (name: string, args: object) => {
    const answer = await app.request("/mcp", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${keys.access_token}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    // With a broken database there is no answer of a tool.
    const [, said = "{}"] = /^data: (.+)$/m.exec(await answer.text()) ?? [];
    return JSON.parse(said).result;
  };
  const use = async (name: string, args: object = {}) => {
    await whileBroken(() => call(name, args));
    await call(name, { ...args, [word]: word });
    const { content, isError } = await call(name, args);
    if (isError) throw new Error(`${name}: ${content[0].text}`);
    used.add(name);
    return JSON.parse(content[0].text).home_data;
  };
  const january = { from: "2027-01-01", to: "2027-01-31" };
  await use("get_overview");
  await use("list_things");
  await use("list_templates");
  await use("get_history");
  await use("get_costs", { ...january, by: "thing" });
  const { id: thingId } = await use("add_thing", { kind: "other", name: word, note: word });
  await use("update_thing", { thingId, version: 1, note: `${word} 2` });
  const plan = { title: word, rule: monthly, expectedIdr: amount };
  const { id: scheduleId } = await use("add_schedule", { thingId, ...plan });
  await use("update_schedule", { scheduleId, version: 1, title: `${word} 2` });
  const { open } = await use("get_thing", { thingId });
  const { id: dateId, version } = open.items[0];
  await use("list_due", { ...january, thingId });
  await use("change_date", { dateId, version, billedIdr: amount });
  const payment = { amountIdr: amount, paidBy: null, note: word };
  await use("mark_done", { dateId, version: version + 1, settledOn: "2027-01-10", payment });
  const content = { kind: "note", happenedOn: "2027-01-10", note: word };
  const { id: entryId } = await use("add_entry", { thingId, content });
  await use("update_entry", { entryId, version: 1, content: { note: `${word} 2` } });
  const targets = [{ type: "entries", id: entryId, version: 2 }];
  await use("request_deletion", { targets, reason: word });
  expect([...used].toSorted()).toEqual(tools.map(({ name }) => name).toSorted());
}

let updates = 0;
/** Somebody writes to the bot or presses a button there. */
async function inTelegram({ text, data }: { text?: string; data?: string }) {
  const from = {
    id: 7319,
    is_bot: false,
    first_name: word,
    last_name: word,
    username: word,
    language_code: "id",
  };
  const message = { message_id: 1, from, chat: { id: 7319, type: "private" }, ...(text && { text }) };
  const post = async () => {
    const update = data ? { callback_query: { id: "press", from, message, data } } : { message };
    const answer = await app.request("/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": bot.secret },
      body: JSON.stringify({ update_id: ++updates, ...update }),
    });
    await finished();
    return answer.status;
  };
  await whileBroken(post);
  expect(await post()).toBe(200);
}

const nextYear = () => new Date("2028-01-12T03:00:00Z");
const twoDaysLater = () => new Date("2027-01-12T03:00:00Z");
/** The worker, first with a database that breaks, then with nobody who takes a message, and then as it should. */
async function remind() {
  const sent: string[] = [];
  const refuse = async (what: object) => {
    throw new Error(`${word} ${JSON.stringify(what)}`);
  };
  const right: Sending = {
    sendMail: async ({ text }) => void sent.push(text),
    bot,
    sendPush: async (_, text) => void sent.push(JSON.stringify(text)),
    mailPerDay: 1000,
    publicUrl,
    tokenFor: await openSigner(worker),
    now: twoDaysLater,
  };
  const wrong: Sending = {
    ...right,
    sendMail: refuse,
    bot: { ...bot, call: (_, body) => refuse(body) },
    sendPush: refuse,
  };
  const run = async (how: Sending) => {
    await planEverySchedule(worker, twoDaysLater());
    await planSummaries(worker, twoDaysLater());
    await sendSummaries(worker, how);
    await sendToBrowsers(worker, how);
  };
  // By next year there are new dates to write.
  await whileBroken(() => planEverySchedule(worker, nextYear()));
  await whileBroken(() => run(wrong).catch(() => undefined));
  await run(wrong);
  await sql(
    "update app.delivery set send_at = now() - interval '1 minute' where status not in ('sent', 'cancelled')",
  );
  await run(right);
  // Without a message that holds the words, the lines above would prove little.
  expect(sent.join()).toContain(word);
}
