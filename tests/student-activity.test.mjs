import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

function loadServerModule(name, dependencies) {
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

const key = "0123456789abcdef";
const geography = loadServerModule("student-geography", {});

// Keep database/email boundaries isolated. The client models transactional writes and
// row-lock waiting; the real PostgreSQL concurrency check is documented in SmokeTests.md.
function studentWorkflow(context, { elapsedMinutes = 60, email = null, found = true, failAt } = {}) {
  let now = Date.parse("2026-12-12T12:00:00Z");
  context.mock.method(Date, "now", () => now);
  context.mock.method(console, "error", () => {});
  let stored = found ? {
    id: 7, key, email, guidelines_read: false, last_active_at: new Date(now - elapsedMinutes * 60_000),
    country_code: null, region_code: null, city: null, postal_code: null,
  } : null;
  let lock = Promise.resolve();
  const events = [];
  const logs = [];
  const emails = [];
  const pool = {
    async query(sql, values) {
      events.push({ type: "pool", sql, values });
      if (sql.startsWith("SELECT")) return { rows: stored ? [{ ...stored }] : [] };
      if (sql.startsWith("INSERT INTO students")) {
        stored = { id: 7, key: values[0], email: values[1], guidelines_read: false, last_active_at: new Date(now),
          country_code: values[2], region_code: values[3], city: values[4], postal_code: values[5] };
        return { rows: [{ ...stored }] };
      }
      assert.ok(sql.startsWith("INSERT INTO logs"));
      logs.push({ severity: values[0], message: values[1] });
      return { rows: [] };
    },
    async connect() {
      events.push({ type: "connect" });
      if (failAt === "connect") throw new Error("Connection failed");
      let unlock;
      let updatedAt;
      const pendingLogs = [];
      return {
        async query(sql, values) {
          events.push({ type: "transaction", sql, values });
          const action = sql.startsWith("INSERT INTO logs") ? "log" : sql.split(/\s/)[0];
          if (failAt === action) throw new Error(`${action} failed`);
          if (action === "SELECT") {
            assert.ok(sql.includes("FOR UPDATE"));
            const previousLock = lock;
            lock = new Promise((resolve) => { unlock = resolve; });
            await previousLock;
            if (!stored || stored.id !== values[0] || now - stored.last_active_at.getTime() < values[1] * 60_000) {
              return { rows: [] };
            }
            return { rows: [{ elapsed_minutes: Math.floor((now - stored.last_active_at.getTime()) / 60_000) }] };
          }
          if (action === "UPDATE") {
            updatedAt = new Date(now);
            return { rows: [{ last_active_at: updatedAt }] };
          }
          if (action === "log") pendingLogs.push({ severity: values[0], message: values[1] });
          if (action === "COMMIT") {
            stored.last_active_at = updatedAt;
            logs.push(...pendingLogs);
          }
          return { rows: [] };
        },
        release() {
          events.push({ type: "release" });
          unlock?.();
        },
      };
    },
  };
  const realLog = loadServerModule("log", { "server-only": {}, resend: {}, "./db": { pool } });
  const log = {
    ...realLog,
    async sendNotification(message) {
      events.push({ type: "email" });
      if (failAt === "email") throw new Error("Email failed");
      emails.push(message);
    },
  };
  const publicLog = loadServerModule("public-log", { "server-only": {}, "./log": log });
  const activity = loadServerModule("student-activity", {
    "server-only": {}, "./db": { pool }, "./log": log, "./public-log": publicLog,
  });
  const students = loadServerModule("students", {
    "server-only": {}, "node:crypto": { randomBytes: () => Buffer.from(key, "hex") },
    "next/headers": { headers: async () => ({ get: () => null }) }, "./db": { pool }, "./log": log,
    "./public-log": publicLog, "./student-geography": geography, "./student-activity": activity,
  });
  return { students, activity, events, logs, emails, getStored: () => stored,
    advance: (milliseconds) => { now += milliseconds; } };
}

for (const elapsedMinutes of [0, 30, 60 - 1 / 60_000, -5]) {
  test(`lookup after ${elapsedMinutes} minutes adds no database round trip or writes`, async (context) => {
    const workflow = studentWorkflow(context, { elapsedMinutes });
    const previous = workflow.getStored().last_active_at;
    const student = await workflow.students.findStudent(key);
    assert.equal(student.last_active_at, previous);
    assert.equal(workflow.events.length, 1);
    assert.ok(workflow.events[0].sql.includes("last_active_at"));
    assert.equal(workflow.logs.length, 0);
    assert.equal(workflow.emails.length, 0);
  });
}

for (const [elapsedMinutes, duration] of [
  [60, "1 hour"], [83, "1 hour and 23 minutes"], [312, "5 hours and 12 minutes"],
  [27 * 60, "1 day and 3 hours"], [74 * 60, "3 days and 2 hours"], [7 * 24 * 60, "7 days"],
  [24 * 60 + 1, "1 day and 1 minute"], [25 * 60 + 23, "1 day and 1 hour"],
  [83 + 59.999 / 60, "1 hour and 23 minutes"],
]) {
  test(`return duration: ${duration} (${elapsedMinutes} minutes)`, async (context) => {
    const workflow = studentWorkflow(context, { elapsedMinutes, email: "student@example.com" });
    const student = await workflow.students.findStudent(key);
    assert.equal(student.last_active_at.getTime(), Date.now());
    assert.equal(workflow.getStored().last_active_at.getTime(), Date.now());
    assert.deepEqual(workflow.logs, [{ severity: "info", message: `Student 7 (student@example.com) returned after ${duration}.` }]);
    assert.deepEqual(workflow.emails, [workflow.logs[0].message]);
    assert.equal(workflow.logs[0].message.includes(key), false);
    assert.deepEqual(workflow.events.slice(-3).map(({ type, sql }) => sql ?? type), ["COMMIT", "release", "email"]);
  });
}

for (const id of [5, 22, 23]) {
  test(`student ${id} returns without a log or email`, async (context) => {
    const workflow = studentWorkflow(context, { email: "student@example.com" });
    workflow.getStored().id = id;
    const student = await workflow.students.findStudent(key);
    assert.equal(student.last_active_at.getTime(), Date.now());
    assert.equal(workflow.getStored().last_active_at.getTime(), Date.now());
    assert.deepEqual(workflow.logs, []);
    assert.deepEqual(workflow.emails, []);
  });
}

test("each successful return resets the 60-minute interval", async (context) => {
  const workflow = studentWorkflow(context);
  await workflow.students.findStudent(key);
  const connections = workflow.events.filter(({ type }) => type === "connect").length;
  workflow.advance(60 * 60_000 - 1);
  await workflow.students.findStudent(key);
  assert.equal(workflow.logs.length, 1);
  assert.equal(workflow.events.filter(({ type }) => type === "connect").length, connections);
  workflow.advance(1);
  await workflow.students.findStudent(key);
  assert.deepEqual(workflow.logs.map(({ message }) => message), [
    "Student 7 (no email provided) returned after 1 hour.",
    "Student 7 (no email provided) returned after 1 hour.",
  ]);
});

test("simultaneous qualifying lookups record one return from the previous timestamp", async (context) => {
  const workflow = studentWorkflow(context, { elapsedMinutes: 312 });
  await Promise.all(Array.from({ length: 8 }, () => workflow.students.findStudent(key)));
  assert.deepEqual(workflow.logs, [{ severity: "info", message: "Student 7 (no email provided) returned after 5 hours and 12 minutes." }]);
  assert.equal(workflow.emails.length, 1);
  assert.equal(workflow.events.filter(({ sql }) => sql?.startsWith("UPDATE")).length, 1);
  assert.equal(workflow.getStored().last_active_at.getTime(), Date.now());
});

for (const failAt of ["connect", "BEGIN", "SELECT", "UPDATE", "log", "COMMIT"]) {
  test(`${failAt} failure preserves the timestamp and Student retrieval`, async (context) => {
    const workflow = studentWorkflow(context, { failAt });
    const previous = workflow.getStored().last_active_at;
    const student = await workflow.students.findStudent(key);
    assert.equal(student.id, 7);
    assert.equal(student.last_active_at, previous);
    assert.equal(workflow.getStored().last_active_at, previous);
    assert.equal(workflow.logs.length, 0);
    assert.equal(workflow.emails.length, 0);
    if (failAt !== "connect") {
      assert.deepEqual(workflow.events.slice(-2).map(({ type, sql }) => sql ?? type), ["ROLLBACK", "release"]);
    }
  });
}

test("email failure leaves the committed return intact", async (context) => {
  const workflow = studentWorkflow(context, { failAt: "email" });
  assert.equal((await workflow.students.findStudent(key)).last_active_at.getTime(), Date.now());
  assert.equal(workflow.logs.length, 1);
  assert.equal(workflow.events.some(({ sql }) => sql === "ROLLBACK"), false);
});

test("creating a Student does not record a return", async (context) => {
  const workflow = studentWorkflow(context, { found: false });
  const student = await workflow.students.createStudent();
  assert.equal(student.last_active_at.getTime(), Date.now());
  await workflow.students.findStudent(key);
  assert.equal(workflow.events.filter(({ type }) => type === "connect").length, 0);
  assert.equal(workflow.logs.length, 1);
  assert.ok(workflow.logs[0].message.includes("created"));
  assert.equal(workflow.logs.some(({ message }) => message.includes("returned after")), false);
});

test("missing, malformed, and unknown Student Keys do not track activity", async (context) => {
  const workflow = studentWorkflow(context, { found: false });
  for (const value of [undefined, "", "invalid", key]) {
    assert.equal(await workflow.students.findStudent(value), null);
  }
  assert.equal(workflow.events.length, 1);
  assert.equal(workflow.logs.length, 0);
  assert.equal(workflow.emails.length, 0);
});
