import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

// Use the existing TypeScript compiler in memory, with only the HTTP/database/email
// boundaries replaced. These tests never connect to a database or send email.
function loadServerModule(name, dependencies = {}) {
  const source = readFileSync(new URL(`../src/server/${name}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  });
  const compiledModule = { exports: {} };
  const require = (name) => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  };
  new Function("require", "module", "exports", outputText)(require, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const geography = loadServerModule("student-geography");
const empty = { country_code: null, region_code: null, city: null, postal_code: null };
const boston = { country_code: "US", region_code: "MA", city: "Boston", postal_code: "02108" };
const key = "0123456789abcdef";

function requestHeaders(values = {}) {
  const names = {
    country_code: "x-vercel-ip-country", region_code: "x-vercel-ip-country-region",
    city: "x-vercel-ip-city", postal_code: "x-vercel-ip-postal-code",
  };
  return { get: (name) => values[Object.keys(names).find((field) => names[field] === name)] ?? null };
}

for (const [name, values, expected] of [
  ["complete headers", boston, boston],
  ["partial headers", { country_code: "CA" }, { ...empty, country_code: "CA" }],
  ["missing headers", {}, empty],
  ["empty headers", { country_code: " ", region_code: "", city: "%20", postal_code: "\t" }, empty],
  ["trimmed, normalized codes", { country_code: " us ", region_code: " ma ", city: "%20Boston%20", postal_code: " 02108 " }, boston],
  ["URL-encoded city", { city: "S%C3%A3o%20Paulo" }, { ...empty, city: "São Paulo" }],
  ["malformed escape", { country_code: "US", city: "Bad%ZZ" }, { ...empty, country_code: "US" }],
  ["malformed UTF-8", { city: "%E0%A4%A" }, empty],
  ["encoded control character", { city: "Boston%00" }, empty],
  ["overlong values", { country_code: "USA", region_code: "ABCD", city: "x".repeat(51), postal_code: "0".repeat(13) }, empty],
  ["invalid codes", { country_code: "1!", region_code: "A!", postal_code: "021@8" }, empty],
  ["non-ASCII codes", { country_code: "ß", region_code: "ﬃ" }, empty],
  ["control characters", { region_code: "A\u0000", city: "Bo\nston", postal_code: "02\u007f108" }, empty],
  ["maximum lengths", { country_code: "GB", region_code: "ABC", city: "x".repeat(50), postal_code: "A".repeat(12) },
    { country_code: "GB", region_code: "ABC", city: "x".repeat(50), postal_code: "A".repeat(12) }],
  ["Unicode character limits", { city: encodeURIComponent("𠮷".repeat(50)) }, { ...empty, city: "𠮷".repeat(50) }],
  ["overlong Unicode city", { city: encodeURIComponent("𠮷".repeat(51)) }, empty],
]) {
  test(`extract geography: ${name}`, () => {
    assert.deepEqual(geography.readStudentGeography(requestHeaders(values)), expected);
  });
}

for (const postalCode of ["02108", "SW1A 1AA", "H2X 1Y4", "12345-6789", "00100", "A1B2C3"]) {
  test(`postal code remains a string: ${postalCode}`, () => {
    assert.equal(geography.readStudentGeography(requestHeaders({ postal_code: postalCode })).postal_code, postalCode);
  });
}

function studentWorkflow({ storedGeography = boston, incoming = {}, found = true,
  failUpdate = false, failInsert = false, failLog = false, concurrentGeography, persistedGeography,
  collisions = 0 } = {}) {
  let stored = found ? { id: 7, key, email: null, guidelines_read: false, last_active_at: new Date(), ...storedGeography } : null;
  const events = [];
  const pool = {
    async query(sql, values) {
      events.push({ type: "query", sql, values });
      if (sql.startsWith("SELECT")) return { rows: stored ? [{ ...stored }] : [] };
      if (sql.startsWith("INSERT INTO students")) {
        if (failInsert) throw new Error("Insert failed");
        if (collisions > 0) {
          collisions -= 1;
          throw { code: "23505", constraint: "students_key_key" };
        }
        stored = { id: 7, key: values[0], email: values[1], guidelines_read: false, last_active_at: new Date(),
          country_code: values[2], region_code: values[3], city: values[4], postal_code: values[5] };
        return { rows: [{ ...stored }] };
      }
      assert.ok(sql.startsWith("UPDATE students SET country_code"));
      if (failUpdate) throw new Error("Update failed");
      if (concurrentGeography) stored = { ...stored, ...concurrentGeography };
      const expectedOld = { country_code: values[5], region_code: values[6], city: values[7], postal_code: values[8] };
      if (!geography.isSameStudentGeography(stored, expectedOld)) return { rows: [] };
      stored = { ...stored, country_code: values[0], region_code: values[1], city: values[2], postal_code: values[3],
        ...persistedGeography };
      return { rows: [{ ...stored }] };
    },
  };
  const log = {
    async writeLog(message, severity = "error", notify = true) {
      if (failLog) throw new Error("Log failed");
      events.push({ type: "log", message, severity });
      if (notify) await log.sendNotification(message);
    },
    async sendNotification(message, subject = "New log added to The Cave") {
      events.push({ type: "email", message, subject });
    },
  };
  const publicLog = loadServerModule("public-log", { "server-only": {}, "./log": log });
  const activity = loadServerModule("student-activity", {
    "server-only": {}, "./db": { pool }, "./log": log, "./public-log": publicLog,
  });
  const students = loadServerModule("students", {
    "server-only": {}, "node:crypto": { randomBytes: () => Buffer.from(key, "hex") },
    "next/headers": { headers: async () => requestHeaders(incoming) },
    "./db": { pool }, "./log": log, "./public-log": publicLog, "./student-geography": geography,
    "./student-activity": activity,
  });
  return { students, events, getStored: () => stored };
}

for (const [name, incoming, expected] of [
  ["complete geography", boston, boston],
  ["partial geography", { city: "Boston" }, { ...empty, city: "Boston" }],
  ["no geography", {}, empty],
  ["invalid geography", { country_code: "USA", city: "Bad%ZZ" }, empty],
]) {
  test(`create Student with ${name}`, async () => {
    const { students, events } = studentWorkflow({ found: false, incoming });
    const student = await students.createStudent("student@example.com");
    assert.deepEqual(geography.getStudentGeography(student), expected);
    const queries = events.filter((event) => event.type === "query");
    assert.equal(queries.length, 1);
    assert.deepEqual(queries[0].values.slice(2), Object.values(expected));
    const logs = events.filter((event) => event.type === "log");
    assert.equal(logs.length, 1);
    assert.equal(logs[0].severity, "info");
    assert.ok(logs[0].message.startsWith("Student id 7 created with email: student@example.com."));
    assert.ok(logs[0].message.includes(JSON.stringify(expected)));
    assert.equal(logs[0].message.includes(key), false);
    const emails = events.filter((event) => event.type === "email");
    assert.equal(emails.length, 1);
    assert.equal(emails[0].subject, "New student created in The Cave");
    assert.equal(emails[0].message, logs[0].message);
    assert.equal(events[0].type, "query");
  });
}

for (const [name, storedGeography, incoming, expected, eventKind] of [
  ["first population", empty, boston, boston, "populated"],
  ["first partial population", empty, { country_code: "US" }, { ...empty, country_code: "US" }, "populated"],
  ["unchanged", boston, boston, boston, null],
  ["all unavailable", boston, {}, boston, null],
  ["all empty", boston, { country_code: " ", region_code: "", city: "%20", postal_code: "" }, boston, null],
  ["invalid unavailable values", boston, { country_code: "USA", city: "Bad%ZZ" }, boston, null],
  ["partial unchanged", boston, { country_code: "US" }, boston, null],
  ["URL encoding unchanged", { ...boston, city: "São Paulo" }, { city: "S%C3%A3o%20Paulo" }, { ...boston, city: "São Paulo" }, null],
  ["all changed", boston, { country_code: "CA", region_code: "QC", city: "Montreal", postal_code: "H2X 1Y4" },
    { country_code: "CA", region_code: "QC", city: "Montreal", postal_code: "H2X 1Y4" }, "changed"],
  ["missing fields become available", { ...boston, postal_code: null }, boston, boston, "changed"],
  ["unknown parent becomes available", { ...boston, region_code: null }, { region_code: "MA" }, boston, "changed"],
  ["postal-only change", boston, { postal_code: "02109" }, { ...boston, postal_code: "02109" }, "changed"],
  ["country changes without children", boston, { country_code: "CA" }, { ...empty, country_code: "CA" }, "changed"],
  ["country changes with partial children", boston, { country_code: "CA", city: "Toronto" },
    { ...empty, country_code: "CA", city: "Toronto" }, "changed"],
  ["region changes without children", boston, { region_code: "NY" },
    { country_code: "US", region_code: "NY", city: null, postal_code: null }, "changed"],
  ["city changes without postal code", boston, { city: "Cambridge" }, { ...boston, city: "Cambridge", postal_code: null }, "changed"],
  ["city changes with postal code", boston, { city: "Cambridge", postal_code: "02138" },
    { ...boston, city: "Cambridge", postal_code: "02138" }, "changed"],
  ["country changes with invalid children", boston, { country_code: "CA", region_code: "TOOLONG", city: "Bad%ZZ", postal_code: "x".repeat(13) },
    { ...empty, country_code: "CA" }, "changed"],
]) {
  test(`retrieve existing Student: ${name}`, async () => {
    const { students, events, getStored } = studentWorkflow({ storedGeography, incoming });
    const student = await students.findStudent(key);
    assert.deepEqual(geography.getStudentGeography(student), expected);
    assert.deepEqual(geography.getStudentGeography(getStored()), expected);
    const queries = events.filter((event) => event.type === "query");
    assert.equal(queries.length, eventKind ? 2 : 1);
    assert.ok(queries[0].sql.includes("country_code, region_code, city, postal_code"));
    const logs = events.filter((event) => event.type === "log");
    assert.equal(logs.length, eventKind ? 1 : 0);
    assert.equal(events.filter((event) => event.type === "email").length, eventKind ? 1 : 0);
    if (eventKind) {
      assert.equal(logs[0].severity, "info");
      assert.ok(logs[0].message.includes(`Student 7 (no email provided) geography has ${eventKind === "populated" ? "been populated" : "changed"}.`));
      assert.ok(logs[0].message.includes(JSON.stringify(expected)));
      if (eventKind === "changed") assert.ok(logs[0].message.includes(`Old geography: ${JSON.stringify(storedGeography)}`));
      assert.equal(events[1].type, "query");
      assert.ok(queries[1].sql.includes("IS NOT DISTINCT FROM"));
      assert.deepEqual(queries[1].values.slice(5), Object.values(storedGeography));
      // Repeating the same request must not issue another UPDATE or informational log.
      await students.findStudent(key);
      assert.equal(events.filter((event) => event.type === "log").length, 1);
      assert.equal(events.filter((event) => event.type === "query" && event.sql.startsWith("UPDATE")).length, 1);
    }
  });
}

test("failed geography update preserves retrieval and emits no successful geography log", async () => {
  const { students, events, getStored } = studentWorkflow({ incoming: { city: "Cambridge" }, failUpdate: true });
  assert.deepEqual(geography.getStudentGeography(await students.findStudent(key)), boston);
  assert.deepEqual(geography.getStudentGeography(getStored()), boston);
  const logs = events.filter((event) => event.type === "log");
  assert.equal(logs.length, 1);
  assert.equal(logs[0].severity, "error");
  assert.equal(logs[0].message, "Could not update geography for Student 7 (no email provided). Error type: Error.");
});

test("logged new geography comes from the database RETURNING values", async () => {
  const persistedGeography = { ...boston, city: "Cambridge", postal_code: "02138" };
  const { students, events } = studentWorkflow({ incoming: { city: "Cambridge" }, persistedGeography });
  assert.deepEqual(geography.getStudentGeography(await students.findStudent(key)), persistedGeography);
  assert.ok(events.find((event) => event.type === "log").message.includes(`New geography: ${JSON.stringify(persistedGeography)}`));
});

test("concurrent geography change produces no stale write or redundant success log", async () => {
  const concurrentGeography = { ...boston, city: "Cambridge", postal_code: null };
  const { students, events, getStored } = studentWorkflow({ incoming: { city: "Cambridge" }, concurrentGeography });
  await students.findStudent(key);
  assert.deepEqual(geography.getStudentGeography(getStored()), concurrentGeography);
  assert.equal(events.filter((event) => event.type === "log").length, 0);
});

test("failed insertion emits no creation log or notification", async () => {
  const { students, events } = studentWorkflow({ found: false, incoming: boston, failInsert: true });
  await assert.rejects(students.createStudent(), /Insert failed/);
  assert.equal(events.filter((event) => event.type !== "query").length, 0);
});

test("key collision retries preserve geography and produce one creation event", async () => {
  const { students, events } = studentWorkflow({ found: false, incoming: boston, collisions: 1 });
  assert.deepEqual(geography.getStudentGeography(await students.createStudent()), boston);
  assert.equal(events.filter((event) => event.type === "query").length, 2);
  assert.equal(events.filter((event) => event.type === "log").length, 1);
  assert.equal(events.filter((event) => event.type === "email").length, 1);
});

test("invalid or missing Student Keys do not query the database", async () => {
  const { students, events } = studentWorkflow();
  for (const value of [undefined, "", "invalid"]) assert.equal(await students.findStudent(value), null);
  assert.equal(events.length, 0);
});

test("unknown Student does not cause a geography write or log", async () => {
  const { students, events } = studentWorkflow({ found: false, incoming: boston });
  assert.equal(await students.findStudent(key), null);
  assert.equal(events.length, 1);
});

test("geography extraction reads only the four geographic headers", () => {
  const requested = [];
  geography.readStudentGeography({ get: (name) => { requested.push(name); return null; } });
  assert.deepEqual(requested, ["x-vercel-ip-country", "x-vercel-ip-country-region", "x-vercel-ip-postal-code", "x-vercel-ip-city"]);
});

test("log failure does not interrupt Student creation or retrieval", async (context) => {
  context.mock.method(console, "error", () => {});
  const created = studentWorkflow({ found: false, incoming: boston, failLog: true });
  assert.deepEqual(geography.getStudentGeography(await created.students.createStudent()), boston);
  assert.equal(created.events.filter((event) => event.type === "email").length, 1);
  const retrieved = studentWorkflow({ incoming: { city: "Cambridge" }, failLog: true });
  assert.equal((await retrieved.students.findStudent(key)).city, "Cambridge");
});
