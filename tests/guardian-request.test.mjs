import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const vite = await createServer({
  server: {
    middlewareMode: true,
    hmr: false,
    watch: null,
    ws: false,
  },
  appType: "custom",
});

after(() => vite.close());

const { GuardianRequestController } =
  await vite.ssrLoadModule("/src/guardianRequest.ts");

function setup() {
  const guardian = new GuardianRequestController();
  const request = guardian.request({ kind: "page", id: 42 });
  return { guardian, request };
}

test("Guardian starts without pending navigation", () => {
  const guardian = new GuardianRequestController();
  assert.equal(guardian.current, null);
});

test("Guardian retains a stable destination", () => {
  const { guardian } = setup();

  assert.deepEqual(
    guardian.current.intent,
    { kind: "page", id: 42 },
  );
});

test("Rapid requests cannot replace the first destination", () => {
  const { guardian } = setup();

  assert.equal(
    guardian.request({ kind: "page", id: 99 }),
    null,
  );

  assert.equal(guardian.current.intent.id, 42);
});

test("Guardian copies and freezes request metadata", () => {
  const guardian = new GuardianRequestController();
  const input = { kind: "page", id: 7 };

  const request = guardian.request(input);
  input.id = 999;

  assert.equal(request.intent.id, 7);
  assert.ok(Object.isFrozen(request));
  assert.ok(Object.isFrozen(request.intent));
});

test("Guardian accepts all supported protected intents", () => {
  for (const intent of [
    { kind: "new" },
    { kind: "page", id: 1 },
    { kind: "rename", id: 2 },
    { kind: "organize", id: 3 },
  ]) {
    const guardian = new GuardianRequestController();

    assert.deepEqual(
      guardian.request(intent).intent,
      intent,
    );
  }
});

test("Guardian rejects invalid navigation destinations", () => {
  for (const intent of [
    null,
    undefined,
    { kind: "unknown" },
    { kind: "notebook", filter: "all" },
    { kind: "page", id: 0 },
    { kind: "page", id: -1 },
    { kind: "rename", id: 1.5 },
    { kind: "organize", id: Infinity },
    { kind: "page", id: "42" },
  ]) {
    const guardian = new GuardianRequestController();

    assert.equal(guardian.request(intent), null);
    assert.equal(guardian.current, null);
  }
});

test("Guardian blocks continuation before a successful save", () => {
  const { guardian, request } = setup();

  assert.equal(guardian.consume(request.token), null);
  assert.equal(guardian.current.phase, "awaiting-decision");
});

test("Guardian rejects duplicate save attempts", () => {
  const { guardian, request } = setup();

  assert.ok(guardian.beginSave(request.token));
  assert.equal(guardian.beginSave(request.token), null);
  assert.equal(guardian.current.phase, "saving");
});

test("Guardian continues exactly once after confirmed save", () => {
  const { guardian, request } = setup();
  const attempt = guardian.beginSave(request.token);

  assert.equal(
    guardian.resolveSave(request.token, attempt, "saved"),
    true,
  );

  assert.deepEqual(
    guardian.consume(request.token),
    { kind: "page", id: 42 },
  );

  assert.equal(guardian.consume(request.token), null);
  assert.equal(guardian.current, null);
});

test("Guardian retains navigation after failed or blocked saves", () => {
  for (const outcome of ["failed", "blocked"]) {
    const { guardian, request } = setup();
    const attempt = guardian.beginSave(request.token);

    guardian.resolveSave(request.token, attempt, outcome);

    assert.equal(guardian.current.phase, "save-failed");
    assert.equal(guardian.current.intent.id, 42);
    assert.equal(guardian.consume(request.token), null);
  }
});

test("Guardian requires explicit duplicate-title confirmation", () => {
  const { guardian, request } = setup();
  const first = guardian.beginSave(request.token);

  guardian.resolveSave(
    request.token,
    first,
    "confirmation-required",
  );

  assert.equal(
    guardian.current.phase,
    "confirmation-required",
  );

  assert.equal(guardian.beginSave(request.token), null);

  const confirmed = guardian.beginSave(request.token, true);

  assert.ok(confirmed);
  assert.notEqual(first, confirmed);
  assert.equal(guardian.current.phase, "saving");
});

test("Guardian rejects premature confirmation", () => {
  const { guardian, request } = setup();

  assert.equal(
    guardian.beginSave(request.token, true),
    null,
  );
});

test("Guardian rejects acknowledgements from earlier attempts", () => {
  const { guardian, request } = setup();
  const first = guardian.beginSave(request.token);

  guardian.resolveSave(request.token, first, "failed");

  const retry = guardian.beginSave(request.token);

  assert.equal(
    guardian.resolveSave(request.token, first, "saved"),
    false,
  );

  assert.equal(guardian.current.phase, "saving");

  assert.equal(
    guardian.resolveSave(request.token, retry, "saved"),
    true,
  );
});

test("Guardian rejects duplicate acknowledgements", () => {
  const { guardian, request } = setup();
  const attempt = guardian.beginSave(request.token);

  guardian.resolveSave(request.token, attempt, "saved");

  assert.equal(
    guardian.resolveSave(request.token, attempt, "saved"),
    false,
  );
});

test("Cancellation clears only the matching request", () => {
  const { guardian, request } = setup();

  assert.equal(guardian.cancel(Symbol("wrong")), false);
  assert.equal(guardian.cancel(request.token), true);
  assert.equal(guardian.current, null);
});

test("Guardian blocks cancellation during an active save", () => {
  const { guardian, request } = setup();

  guardian.beginSave(request.token);

  assert.equal(guardian.cancel(request.token), false);
  assert.equal(guardian.current.phase, "saving");
});

test("Old acknowledgements cannot authorize a new destination", () => {
  const { guardian, request } = setup();
  const first = guardian.beginSave(request.token);

  guardian.resolveSave(request.token, first, "failed");
  guardian.cancel(request.token);

  const next = guardian.request({ kind: "page", id: 99 });
  const nextAttempt = guardian.beginSave(next.token);

  assert.equal(
    guardian.resolveSave(request.token, first, "saved"),
    false,
  );

  assert.equal(guardian.current.intent.id, 99);
  assert.equal(guardian.current.phase, "saving");

  guardian.resolveSave(next.token, nextAttempt, "saved");

  assert.deepEqual(
    guardian.consume(next.token),
    { kind: "page", id: 99 },
  );
});

test("Unknown save outcomes fail closed", () => {
  const { guardian, request } = setup();
  const attempt = guardian.beginSave(request.token);

  guardian.resolveSave(
    request.token,
    attempt,
    "draft-protected",
  );

  assert.equal(guardian.current.phase, "save-failed");
  assert.equal(guardian.consume(request.token), null);
});
