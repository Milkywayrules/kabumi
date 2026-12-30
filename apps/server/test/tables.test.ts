import { getTableColumns } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { Client } from "pg";
import { expect, test } from "vitest";
import * as tables from "../src/db/tables.ts";
import { newDatabase } from "./database.ts";
import { query } from "./postgres.ts";

type Column = {
  type: string;
  required: boolean;
  filledIn: boolean;
  primary: boolean;
  values: string[] | null;
};

test("Drizzle knows every table and column as the migrations made them", async () => {
  const { adminUrl } = await newDatabase();
  const db = new Client({ connectionString: adminUrl });
  await db.connect();
  const { rows } = await db
    .query<Column & { name: string }>(`
      select n.nspname || '.' || c.relname || '.' || a.attname as name,
        format_type(a.atttypid, a.atttypmod) as type,
        a.attnotnull as required,
        a.atthasdef as "filledIn",
        exists (select from pg_constraint k where k.conrelid = c.oid and k.contype = 'p' and k.conkey = array[a.attnum]) as primary,
        (select array(select m[1] from regexp_matches(pg_get_constraintdef(k.oid), '''([^'']+)''::text', 'g') m)
          from pg_constraint k where k.conrelid = c.oid and k.contype = 'c' and k.conkey = array[a.attnum]
            and pg_get_constraintdef(k.oid) like '%= ANY (ARRAY[%') as values
      from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('app', 'auth') and c.relkind = 'r'
    `)
    .finally(() => db.end());
  const real = Object.fromEntries(rows.map(({ name, ...column }) => [name, column]));

  const known: Record<string, Column> = {};
  for (const table of Object.values(tables)) {
    if (!(table instanceof PgTable)) continue;
    const { schema, name, columns } = getTableConfig(table);
    for (const [property, column] of Object.entries(getTableColumns(table)))
      expect(property.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)).toBe(column.name);
    for (const column of columns) {
      known[`${schema}.${name}.${column.name}`] = {
        type: column.getSQLType().replace(/^time$/, "time without time zone"),
        required: column.notNull,
        filledIn: column.hasDefault,
        primary: column.primary,
        values: column.enumValues?.length ? [...column.enumValues] : null,
      };
    }
  }
  expect(Object.keys(real).length).toBeGreaterThan(200);
  expect(known).toEqual(real);
});

type Place = "history" | "download" | "erased";
/** Every table without one of the three, and why. A new table has to have all of them or stand here. */
const without: Record<string, Partial<Record<Place, string>>> = {
  household: { erased: "it is the home itself, and all others go with it" },
  occurrence: { history: "has it, except for a new guess of the day, which the app works out by itself" },
  file: { erased: "eraseFiles goes first, because the stored file has to go before its row" },
  person: {
    history: "a name belongs to a person and not to a home",
    download: "only the name is there, under the people of the home",
    erased: "eraseAccount empties the name, because old payments of others point to it",
  },
  person_setting: {
    history: "how somebody uses the app is not the business of the others at home",
    download: "the same",
    erased: "eraseAccount",
  },
  consent: {
    history: "between one person and us, with its own dates",
    download: "the same",
    erased: "eraseAccount",
  },
  channel: {
    history: "how we reach one person",
    download: "the same, and it holds addresses",
    erased: "eraseAccount",
  },
  delivery: {
    history: "written by the app and not by people",
    download: "what we sent to one person",
    erased: "eraseAccount",
  },
  delivery_item: {
    history: "written by the app and not by people",
    download: "what we sent to one person",
  },
  invitation: {
    history: "who came in stands in the history through membership",
    download: "a way in, and over within 7 days",
  },
  ownership_claim: {
    history: "a new owner stands in the history through membership",
    download: "a request between people, and the copy names them without their roles",
  },
  ai_connection: {
    history: "its page lists it, and each of its changes names it",
    download: "a way in for a program, and nothing about the home",
  },
  deletion_request: {
    history: "what was deleted stands there",
    download: "a question from a program, which goes after 7 days",
  },
  event: {
    history: "it is the history",
    download: "it still holds what was replaced or thrown away, and a copy holds only what is there now",
  },
  export: {
    history: "nobody else at home learns who took a copy",
    download: "it is the download",
    erased: "openDownloads clears it after 30 days, because whoever left still gets the copy",
  },
  telegram_link: { history: "a code for some minutes", download: "the same", erased: "eraseAccount" },
  telegram_update: {
    history: "only numbers, so that nothing counts twice",
    download: "the same",
    erased: "tidy",
  },
  server_key: { history: "ours", download: "ours", erased: "ours" },
  rate_limit: { history: "only counts", download: "the same", erased: "tidy" },
  journal: {
    history: "what the backups have to know, with ids only",
    download: "the same",
    erased: "it has to outlive what was erased",
  },
};

test("every table has a history, a place in the download and an end, or a reason why not", async () => {
  const { adminUrl } = await newDatabase();
  const ask = async (text: string) => (await query(adminUrl, text)).map((row) => String(row["name"]));
  const all = await ask("select tablename as name from pg_tables where schemaname = 'app'");
  // A new row and a changed one can have a trigger each.
  const history = await ask(`
    select c.relname as name from pg_trigger t join pg_class c on c.oid = t.tgrelid
    where t.tgfoid = 'app.record_event()'::regprocedure and t.tgenabled <> 'D'
      and t.tgattr = '' and t.tgqual is null
    group by c.relname having bit_or(t.tgtype::int) & 20 = 20`);
  // What goes when its home goes.
  const erased = await ask(`
    with recursive gone as (
      select 'app.household'::regclass::oid as id
      union select k.conrelid from pg_constraint k join gone on k.confrelid = gone.id where k.contype = 'f' and k.confdeltype = 'c'
        -- A row that may leave it empty would stay.
        and not exists (select from pg_attribute a where a.attrelid = k.conrelid and a.attnum = any (k.conkey) and not a.attnotnull)
    )
    select c.relname as name from gone join pg_class c on c.oid = gone.id where c.oid <> 'app.household'::regclass`);
  const [snapshot] = await ask(
    "select pg_get_functiondef('app.household_snapshot(uuid)'::regprocedure) as name",
  );
  // Each part of the copy takes its rows from the first table that it names.
  const download = [...snapshot!.matchAll(/^ {4}'\w+', \(select .*? from app\.(\w+)/gm)].map(
    ([, name]) => name!,
  );

  const has: Record<Place, string[]> = { history, download, erased };
  const missing = Object.fromEntries(
    all
      .map(
        (table) =>
          [
            table,
            (Object.keys(has) as Place[]).filter((place) => !has[place].includes(table)).toSorted(),
          ] as const,
      )
      .filter(([, places]) => places.length > 0),
  );
  const explained = Object.fromEntries(
    Object.entries(without).map(([table, why]) => [table, Object.keys(why).toSorted()]),
  );
  expect(missing).toEqual(explained);
  // What belongs to a home never stands anywhere else, where this test does not look.
  expect(
    await ask(`
      select conrelid::regclass::text as name from pg_constraint
      where contype = 'f' and confrelid in (select oid from pg_class where relnamespace = 'app'::regnamespace)
        and conrelid not in (select oid from pg_class where relnamespace = 'app'::regnamespace)
      union select table_schema || '.' || table_name from information_schema.columns
      where table_schema <> 'app' and column_name in ('household_id', 'thing_id')`),
  ).toEqual([]);
  expect(
    await ask(`
      select distinct schemaname as name from pg_tables
      where schemaname not in ('pg_catalog', 'information_schema') order by 1`),
  ).toEqual(["app", "auth", "migration"]);
});
