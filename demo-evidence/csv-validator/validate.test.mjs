import test from "node:test";
import assert from "node:assert/strict";
import { validateRow } from "./validate.mjs";

test("accepts a valid row", () => {
  const result = validateRow({ name: "Ada Lovelace", email: "ada@example.com" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.value, { name: "Ada Lovelace", email: "ada@example.com" });
});

test("trims surrounding whitespace", () => {
  const result = validateRow({ name: "  Ada Lovelace  ", email: "\tada@example.com \n" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { name: "Ada Lovelace", email: "ada@example.com" });
});

test("reports a missing name", () => {
  const result = validateRow({ name: "   ", email: "ada@example.com" });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, ["name is required"]);
});

test("reports a missing email", () => {
  const result = validateRow({ name: "Ada Lovelace" });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, ["email is required"]);
});

test("reports a malformed email", () => {
  const result = validateRow({ name: "Ada Lovelace", email: "ada at example" });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, ["email is invalid"]);
});

test("reports both errors for an empty row", () => {
  const result = validateRow({});
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, ["name is required", "email is required"]);
});
