import { expect, test } from "vitest";
import { readSettings } from "../src/settings.ts";

const urlOf = (login: string) => `postgres://${login}:secret@db:5432/app`;
const good = {
  APP_ENV: "staging",
  APP_PUBLIC_URL: "https://example.com/",
  DB_WEB_URL: "postgres://app_web:secret@db:5432/app",
  HEALTHCHECKS_PING_KEY: "key",
  DB_AI_URL: "postgres://app_ai:secret@db:5432/app",
  DB_AUTH_URL: "postgres://app_auth:secret@db:5432/app",
  AUTH_SECRET: "a1".repeat(32),
  AUTH_SIGN_UP_EMAILS: "sari@example.com, Bagas@example.com",
  MAIL_FROM: "Test <test@example.com>",
  MAIL_RESEND_API_KEY: "key",
  S3_FILES_ENDPOINT: "https://storage.example.com/",
  S3_FILES_BUCKET: "app-files",
  S3_FILES_ACCESS_KEY_ID: "id",
  S3_FILES_SECRET_ACCESS_KEY: "secret",
};

test("complete settings are read", () => {
  expect(readSettings("server", good)).toMatchObject({
    APP_ENV: "staging",
    APP_PUBLIC_URL: "https://example.com",
    PORT: 3000,
    AUTH_SIGN_UP_EMAILS: ["sari@example.com", "bagas@example.com"],
  });
});

test("a mistake names every setting and shows no value", () => {
  const bad = {
    ...good,
    APP_ENV: "prod-secret",
    APP_PUBLIC_URL: " ",
    DB_WEB_URL: "mysql://root:hunter2@db",
    AUTH_SIGN_UP_EMAILS: "sari@example.com;bagas",
  };
  expect(() => readSettings("server", bad)).toThrow(
    /^These settings are missing or wrong: APP_ENV, APP_PUBLIC_URL, AUTH_SIGN_UP_EMAILS, DB_WEB_URL$/,
  );
});

test("a deployment needs HTTPS and the alarm, a local computer does not", () => {
  const { HEALTHCHECKS_PING_KEY: _, ...rest } = { ...good, APP_PUBLIC_URL: "http://example.com" };
  expect(() => readSettings("server", rest)).toThrow(/: APP_PUBLIC_URL, HEALTHCHECKS_PING_KEY$/);
  expect(readSettings("server", { ...rest, APP_ENV: "local" }).APP_ENV).toBe("local");
  expect(() => readSettings("server", { ...good, HEALTHCHECKS_URL: "http://example.com" })).toThrow(
    /: HEALTHCHECKS_URL$/,
  );
});

test("a deployment needs a storage for proofs behind HTTPS, a local computer does not", () => {
  const {
    S3_FILES_ENDPOINT: _,
    S3_FILES_BUCKET: _name,
    S3_FILES_ACCESS_KEY_ID: _id,
    S3_FILES_SECRET_ACCESS_KEY: _key,
    ...rest
  } = good;
  expect(() => readSettings("server", rest)).toThrow(
    /: S3_FILES_ACCESS_KEY_ID, S3_FILES_BUCKET, S3_FILES_ENDPOINT, S3_FILES_SECRET_ACCESS_KEY$/,
  );
  expect(() => readSettings("server", { ...good, S3_FILES_ENDPOINT: "http://storage.example.com" })).toThrow(
    /: S3_FILES_ENDPOINT$/,
  );
  expect(readSettings("server", { ...rest, APP_ENV: "local" }).S3_FILES_ENDPOINT).toBeUndefined();
  expect(readSettings("server", good).S3_FILES_ENDPOINT).toBe("https://storage.example.com");
});

test("Telegram works without a bot, and a token has to look like one", () => {
  expect(readSettings("server", good).TELEGRAM_BOT_TOKEN).toBeUndefined();
  const token = `12345:${"x".repeat(35)}`;
  expect(readSettings("server", { ...good, TELEGRAM_BOT_TOKEN: token }).TELEGRAM_BOT_TOKEN).toBe(token);
  const wrong = { ...good, TELEGRAM_BOT_TOKEN: "@our_bot", TELEGRAM_API_URL: "http://127.0.0.1:1" };
  expect(() => readSettings("server", wrong)).toThrow(/: TELEGRAM_BOT_TOKEN$/);
  expect(() => readSettings("server", { ...wrong, TELEGRAM_BOT_TOKEN: token })).toThrow(
    /: TELEGRAM_API_URL$/,
  );
});

test("a deployment needs email and a list of who may join, a local computer does not", () => {
  const { MAIL_FROM: _, MAIL_RESEND_API_KEY: _key, AUTH_SIGN_UP_EMAILS: _list, ...rest } = good;
  const { S3_FILES_ENDPOINT, S3_FILES_BUCKET, S3_FILES_ACCESS_KEY_ID, S3_FILES_SECRET_ACCESS_KEY } = good;
  expect(() => readSettings("server", rest)).toThrow(
    /: AUTH_SIGN_UP_EMAILS, MAIL_FROM, MAIL_RESEND_API_KEY$/,
  );
  const { DB_WEB_URL, DB_AUTH_URL } = good;
  const worker = {
    APP_ENV: "staging",
    APP_PUBLIC_URL: "https://example.com",
    HEALTHCHECKS_PING_KEY: "key",
    S3_FILES_ENDPOINT,
    S3_FILES_BUCKET,
    S3_FILES_ACCESS_KEY_ID,
    S3_FILES_SECRET_ACCESS_KEY,
    DB_WEB_URL,
    DB_AUTH_URL,
    DB_ADMIN_URL: urlOf("postgres"),
    DB_WORKER_URL: urlOf("app_worker"),
    DB_AI_URL: urlOf("app_ai"),
    DB_BACKUP_URL: urlOf("app_backup"),
  };
  expect(() => readSettings("worker", worker)).toThrow(/: MAIL_FROM, MAIL_RESEND_API_KEY$/);
  expect(readSettings("server", { ...rest, APP_ENV: "local" }).MAIL_PER_DAY).toBe(100);
  expect(readSettings("server", { ...good, AUTH_SIGN_UP_EMAILS: "*" }).AUTH_SIGN_UP_EMAILS).toEqual(["*"]);
});

test.each([
  "postgres://postgres:secret@db/app",
  "postgres://app_worker:secret@db/app",
  "postgres://app_web@db/app",
  "postgres://app_web:se/cret@db/app",
  "postgres://app_web:secret@db/app?user=postgres",
])("the server refuses another login: %s", (url) => {
  expect(() => readSettings("server", { ...good, DB_WEB_URL: url })).toThrow(/: DB_WEB_URL$/);
});

test("a part refuses to start with the settings of another", () => {
  const all = {
    ...good,
    DB_ADMIN_URL: "postgres://a:b@db/app",
    SERVICE_HEX_64_BACKUP: "a1",
    BACKUP_ENCRYPTION_KEY: "",
  };
  expect(() => readSettings("server", all)).toThrow(
    /^These settings belong to other parts: DB_ADMIN_URL, SERVICE_HEX_64_BACKUP$/,
  );
});

test("the backup needs a whole key and a storage behind HTTPS", () => {
  const ops = {
    APP_ENV: good.APP_ENV,
    APP_PUBLIC_URL: good.APP_PUBLIC_URL,
    HEALTHCHECKS_PING_KEY: "key",
    DB_BACKUP_URL: "postgres://app_backup:secret@db/app",
    BACKUP_ENCRYPTION_KEY: "a1".repeat(32),
    S3_BACKUPS_ENDPOINT: "https://storage.example.com/",
    S3_BACKUPS_BUCKET: "test-backups",
    S3_BACKUPS_ACCESS_KEY_ID: "id",
    S3_BACKUPS_SECRET_ACCESS_KEY: "secret",
  };
  expect(readSettings("ops", ops).S3_BACKUPS_ENDPOINT).toBe("https://storage.example.com");
  const wrong = { ...ops, BACKUP_ENCRYPTION_KEY: "a1", S3_BACKUPS_BUCKET: "a/b" };
  expect(() => readSettings("ops", wrong)).toThrow(/: BACKUP_ENCRYPTION_KEY, S3_BACKUPS_BUCKET$/);
  expect(() => readSettings("ops", { ...ops, S3_BACKUPS_ENDPOINT: "http://storage" })).toThrow(
    /: S3_BACKUPS_ENDPOINT$/,
  );
});
