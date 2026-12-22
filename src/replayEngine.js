/**
 * Deterministic Workflow Retry & Replay Trace Auditing Engine (Zero Dependencies).
 * Evaluates redacted execution traces for duplicate side-effects, missing required effects,
 * unexpected/out-of-order effects, input payload drift across retries, and insufficient observed runs.
 */

import crypto from "node:crypto";

const SIDE_EFFECT_KINDS = new Set([
  "charge",
  "payment",
  "transfer",
  "usdc_payout",
  "payout",
  "refund",
  "webhook",
  "email",
  "sms",
  "mint",
  "write",
  "db_insert",
  "db_update",
  "side_effect",
  "api_mutation",
]);

const COMMITTED_STATUSES = new Set(["committed", "succeeded", "success", "completed", "settled", "ok"]);
const FAILED_STATUSES = new Set(["failed", "error", "timeout", "aborted", "cancelled", "rolled_back"]);

function sha256(obj) {
  return crypto.createHash("sha256").update(canonicalJson(obj)).digest("hex");
}

export function canonicalJson(val) {
  if (val === null || typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map((x) => canonicalJson(x)).join(",")}]`;
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(val[k])}`).join(",")}}`;
}

function normalizeEvent(ev, idx) {
  const stepId = String(ev.stepId || ev.step || ev.name || `step_${idx + 1}`).trim();
  const kind = String(ev.kind || ev.type || "side_effect").trim().toLowerCase();
  const status = String(ev.status || "committed").trim().toLowerCase();
  const attempt = Number.isFinite(Number(ev.attempt)) ? Math.max(1, Math.floor(Number(ev.attempt))) : 1;
  const runId = String(ev.runId || ev.traceRunId || `run_${attempt}`).trim();
  const stepIndex = Number.isFinite(Number(ev.stepIndex)) ? Number(ev.stepIndex) : idx;
  const tsMs = Number.isFinite(Number(ev.tsMs)) ? Number(ev.tsMs) : idx * 100;
  const idempotencyKey =
    ev.idempotencyKey !== undefined && ev.idempotencyKey !== null && String(ev.idempotencyKey).trim() !== ""
      ? String(ev.idempotencyKey).trim()
      : null;
  const inputHash = ev.inputHash
    ? String(ev.inputHash).trim()
    : ev.input !== undefined
    ? `sha256:${sha256(ev.input).slice(0, 16)}`
    : null;
  const isSideEffect =
    typeof ev.sideEffect === "boolean" ? ev.sideEffect : SIDE_EFFECT_KINDS.has(kind);

  return {
    seq: idx,
    stepId,
    kind,
    status,
    attempt,
    runId,
    stepIndex,
    tsMs,
    idempotencyKey,
    inputHash,
    isSideEffect,
    redactedMeta: ev.redactedMeta || null,
  };
}

export function validateTraceInput(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Trace payload must be a JSON object with an events array." };
  }
  if (!Array.isArray(raw.events) || raw.events.length === 0) {
    return { ok: false, error: "Field 'events' must be a non-empty array (1 to 250 workflow events)." };
  }
  if (raw.events.length > 250) {
    return { ok: false, error: "Field 'events' exceeds 250 event limit per audit call." };
  }
  for (let i = 0; i < raw.events.length; i++) {
    const ev = raw.events[i];
    if (!ev || typeof ev !== "object" || Array.isArray(ev)) {
      return { ok: false, error: `events[${i}] must be an object.` };
    }
    if (!ev.stepId && !ev.step && !ev.name) {
      return { ok: false, error: `events[${i}] requires stepId (or step/name).` };
    }
  }
  if (raw.minObservedRuns !== undefined) {
    const m = Number(raw.minObservedRuns);
    if (!Number.isFinite(m) || m < 1 || m > 20) {
      return { ok: false, error: "minObservedRuns must be an integer between 1 and 20." };
    }
  }
  return { ok: true };
}

export function validateDiffInput(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Diff payload must be a JSON object with 'baseline' and 'replay' traces." };
  }
  const vBase = validateTraceInput(raw.baseline);
  if (!vBase.ok) return { ok: false, error: `baseline invalid: ${vBase.error}` };
  const vRep = validateTraceInput(raw.replay);
  if (!vRep.ok) return { ok: false, error: `replay invalid: ${vRep.error}` };
  return { ok: true };
}

export function validateFixturesInput(raw = {}) {
  const validScenarios = new Set([
    "all",
    "duplicate_charge",
    "missing_compensation",
    "stale_idempotency_key",
    "out_of_order_webhook",
    "clean_idempotent_recovery",
  ]);
  const scenario = String(raw.scenario || "all").trim().toLowerCase();
  if (!validScenarios.has(scenario)) {
    return {
      ok: false,
      error: `Unsupported scenario '${scenario}'. Allowed: ${[...validScenarios].join(", ")}.`,
    };
  }
  const workflowId = String(raw.workflowId || "wf-checkout-retry").trim();
  if (!/^[a-zA-Z0-9_-]{2,64}$/.test(workflowId)) {
    return { ok: false, error: "workflowId must match ^[a-zA-Z0-9_-]{2,64}$." };
  }
  return { ok: true, scenario, workflowId };
}

export function auditWorkflowReplay(rawTrace) {
  const check = validateTraceInput(rawTrace);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const workflowId = String(rawTrace.workflowId || "workflow-unnamed").trim();
  const minObservedRuns = Number.isFinite(Number(rawTrace.minObservedRuns))
    ? Math.max(1, Math.floor(Number(rawTrace.minObservedRuns)))
    : 2;
  const idempotencyKeyRequired = rawTrace.idempotencyKeyRequired !== false;
  const requiredEffects = Array.isArray(rawTrace.requiredEffects)
    ? rawTrace.requiredEffects.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const expectedSteps = Array.isArray(rawTrace.expectedSteps)
    ? rawTrace.expectedSteps.map((s) => String(s).trim()).filter(Boolean)
    : [];

  const events = rawTrace.events.map(normalizeEvent);
  const observedRunKeys = new Set(events.map((e) => `${e.runId}:${e.attempt}`));
  const explicitRuns = Number.isFinite(Number(rawTrace.observedRuns))
    ? Math.max(1, Math.floor(Number(rawTrace.observedRuns)))
    : 0;
  const observedRuns = Math.max(explicitRuns, observedRunKeys.size);
  const insufficientRuns = observedRuns < minObservedRuns;

  const duplicateEffects = [];
  const missingEffects = [];
  const unexpectedEffects = [];
  const inputDrift = [];
  const keyCollisions = [];
  const missingIdempotencyKeys = [];

  // Group events by logical stepId
  const byStep = new Map();
  const byIdempKey = new Map();

  for (const ev of events) {
    if (!byStep.has(ev.stepId)) byStep.set(ev.stepId, []);
    byStep.get(ev.stepId).push(ev);

    if (ev.idempotencyKey && ev.isSideEffect) {
      if (!byIdempKey.has(ev.idempotencyKey)) byIdempKey.set(ev.idempotencyKey, []);
      byIdempKey.get(ev.idempotencyKey).push(ev);
    }
  }

  // 1. Check duplicate committed side-effects and input drift per step
  for (const [stepId, list] of byStep.entries()) {
    const committedSideEffects = list.filter((e) => e.isSideEffect && COMMITTED_STATUSES.has(e.status));
    if (committedSideEffects.length > 1) {
      const distinctKeys = new Set(committedSideEffects.map((e) => e.idempotencyKey || "__MISSING__"));
      const dedupSafe =
        distinctKeys.size === 1 &&
        !distinctKeys.has("__MISSING__") &&
        committedSideEffects.every((e) => e.dedupEnforced === true);
      if (!dedupSafe) {
        duplicateEffects.push({
          stepId,
          kind: committedSideEffects[0].kind,
          committedCount: committedSideEffects.length,
          attempts: committedSideEffects.map((e) => e.attempt),
          idempotencyKeys: [...distinctKeys],
          severity: "CRITICAL",
          reason:
            distinctKeys.has("__MISSING__")
              ? "Multiple committed side-effects without idempotencyKey."
              : distinctKeys.size > 1
              ? "Retry regenerated a fresh idempotencyKey, causing duplicate commits."
              : "Side-effect committed multiple times across retries without server-side dedup.",
        });
      }
    }

    // Missing idempotencyKey on retryable side-effects
    if (idempotencyKeyRequired) {
      const missingKeyEvs = list.filter((e) => e.isSideEffect && !e.idempotencyKey);
      if (missingKeyEvs.length > 0) {
        missingIdempotencyKeys.push({
          stepId,
          kind: missingKeyEvs[0].kind,
          attempts: missingKeyEvs.map((e) => e.attempt),
          severity: "HIGH",
        });
      }
    }

    // Input payload hash drift across retries for same step
    const hashes = new Set(list.map((e) => e.inputHash).filter(Boolean));
    if (hashes.size > 1) {
      inputDrift.push({
        stepId,
        distinctInputHashes: [...hashes],
        attempts: list.map((e) => ({ attempt: e.attempt, inputHash: e.inputHash })),
        severity: "HIGH",
        reason: "Input payload hash mutated between retry attempts for the same stepId.",
      });
    }
  }

  // 2. Check idempotencyKey reuse across DIFFERENT stepIds or different input hashes
  for (const [key, list] of byIdempKey.entries()) {
    const stepSet = new Set(list.map((e) => e.stepId));
    const hashSet = new Set(list.map((e) => e.inputHash).filter(Boolean));
    if (stepSet.size > 1 || hashSet.size > 1) {
      keyCollisions.push({
        idempotencyKey: key,
        stepIds: [...stepSet],
        distinctInputHashes: [...hashSet],
        severity: "HIGH",
        reason: "Same idempotencyKey reused across distinct steps or mutated inputs.",
      });
    }
  }

  // 3. Check missing requiredEffects
  for (const reqStep of requiredEffects) {
    const list = byStep.get(reqStep) || [];
    const committed = list.some((e) => COMMITTED_STATUSES.has(e.status));
    if (!committed) {
      missingEffects.push({
        stepId: reqStep,
        observedStatuses: list.map((e) => e.status),
        severity: "CRITICAL",
        reason:
          list.length === 0
            ? "Required effect never appeared in any observed run."
            : "Required effect never reached committed/succeeded state.",
      });
    }
  }

  // 4. Check unexpected steps & out-of-order causality inversions
  let hasCausalityInversion = false;
  if (expectedSteps.length > 0) {
    const allowedSet = new Set([...expectedSteps, ...requiredEffects]);
    for (const ev of events) {
      if (!allowedSet.has(ev.stepId)) {
        unexpectedEffects.push({
          stepId: ev.stepId,
          kind: ev.kind,
          attempt: ev.attempt,
          status: ev.status,
          severity: "HIGH",
          reason: "Step emitted in trace is absent from expectedSteps/requiredEffects.",
        });
      }
    }

    // Ordering check within each (runId, attempt)
    const orderIdx = new Map(expectedSteps.map((s, i) => [s, i]));
    const byAttempt = new Map();
    for (const ev of events) {
      const k = `${ev.runId}:${ev.attempt}`;
      if (!byAttempt.has(k)) byAttempt.set(k, []);
      byAttempt.get(k).push(ev);
    }
    for (const [runKey, runEvents] of byAttempt.entries()) {
      let maxSeen = -1;
      for (const ev of runEvents) {
        if (!orderIdx.has(ev.stepId)) continue;
        const pos = orderIdx.get(ev.stepId);
        if (pos < maxSeen) {
          hasCausalityInversion = true;
          unexpectedEffects.push({
            stepId: ev.stepId,
            runKey,
            severity: "CRITICAL",
            reason: `Out-of-order execution detected in ${runKey}: '${ev.stepId}' executed after a downstream step.`,
          });
        }
        maxSeen = Math.max(maxSeen, pos);
      }
    }
  }

  // Check if any step executed AFTER a terminal abort/rollback in same run
  const byRun = new Map();
  for (const ev of events) {
    if (!byRun.has(ev.runId)) byRun.set(ev.runId, []);
    byRun.get(ev.runId).push(ev);
  }
  for (const [runId, runEvents] of byRun.entries()) {
    let terminalAbortedAt = null;
    for (const ev of runEvents) {
      if (ev.status === "aborted" || ev.status === "rolled_back") {
        terminalAbortedAt = ev.stepId;
      } else if (terminalAbortedAt && ev.isSideEffect && COMMITTED_STATUSES.has(ev.status) && ev.attempt === 1) {
        unexpectedEffects.push({
          stepId: ev.stepId,
          runId,
          severity: "HIGH",
          reason: `Side-effect '${ev.stepId}' committed after terminal state from '${terminalAbortedAt}'.`,
        });
      }
    }
  }

  // Scoring & Verdict
  let score = 100;
  score -= duplicateEffects.length * 35;
  score -= missingEffects.length * 30;
  score -= unexpectedEffects.length * 18;
  score -= inputDrift.length * 15;
  score -= keyCollisions.length * 20;
  score -= missingIdempotencyKeys.length * 10;
  if (insufficientRuns) score -= 20;
  score = Math.max(0, Math.min(100, score));

  const hasCriticalFailure =
    duplicateEffects.length > 0 ||
    missingEffects.length > 0 ||
    keyCollisions.length > 0 ||
    hasCausalityInversion;
  const hasWarn =
    unexpectedEffects.length > 0 || inputDrift.length > 0 || missingIdempotencyKeys.length > 0;

  let verdict = "PASS";
  if (hasCriticalFailure || score < 60) {
    verdict = "FAIL";
  } else if (insufficientRuns) {
    verdict = "INSUFFICIENT_DATA";
  } else if (hasWarn) {
    verdict = "WARN";
  }

  const recommendations = [];
  if (duplicateEffects.length > 0) {
    recommendations.push("Derive deterministic idempotency keys from workflowRunId + stepId + canonical input digest.");
  }
  if (missingEffects.length > 0) {
    recommendations.push("Add outbox/compensation retry guarantees for uncommitted requiredEffects.");
  }
  if (inputDrift.length > 0) {
    recommendations.push("Freeze serialized input payloads prior to step retry loops to eliminate hash drift.");
  }
  if (missingIdempotencyKeys.length > 0) {
    recommendations.push("Attach an explicit idempotencyKey to every mutating side-effect event.");
  }
  if (insufficientRuns) {
    recommendations.push(
      `Collect at least ${minObservedRuns} observed runs/retry attempts before promoting workflow to PASS.`
    );
  }
  if (recommendations.length === 0) {
    recommendations.push("Retry trace satisfies idempotency, completeness, ordering, and run-coverage invariants.");
  }

  const committedCount = events.filter((e) => COMMITTED_STATUSES.has(e.status)).length;
  const failedCount = events.filter((e) => FAILED_STATUSES.has(e.status)).length;

  const coreResult = {
    ok: true,
    service: "replaypulse-x402",
    workflowId,
    verdict,
    safetyScore: score,
    observedRuns,
    minObservedRuns,
    insufficientRuns,
    summary: {
      totalEvents: events.length,
      committedEvents: committedCount,
      failedEvents: failedCount,
      duplicateCount: duplicateEffects.length,
      missingCount: missingEffects.length,
      unexpectedCount: unexpectedEffects.length,
      inputDriftCount: inputDrift.length,
      keyCollisionCount: keyCollisions.length,
      missingIdempotencyKeyCount: missingIdempotencyKeys.length,
    },
    duplicateEffects,
    missingEffects,
    unexpectedEffects,
    inputDrift,
    keyCollisions,
    missingIdempotencyKeys,
    recommendations,
  };

  return {
    ...coreResult,
    traceDigest: `sha256:${sha256({ workflowId, verdict, summary: coreResult.summary })}`,
    checkedAt: new Date().toISOString(),
  };
}

export function diffWorkflowReplays(raw) {
  const check = validateDiffInput(raw);
  if (!check.ok) throw new Error(check.error);

  const baseAudit = auditWorkflowReplay({ ...raw.baseline, minObservedRuns: 1 });
  const replayAudit = auditWorkflowReplay({ ...raw.replay, minObservedRuns: 1 });

  const baseEvs = raw.baseline.events.map(normalizeEvent);
  const repEvs = raw.replay.events.map(normalizeEvent);

  const countEffects = (evs) => {
    const map = {};
    for (const e of evs) {
      if (!COMMITTED_STATUSES.has(e.status)) continue;
      map[e.stepId] = (map[e.stepId] || 0) + 1;
    }
    return map;
  };

  const baseCounts = countEffects(baseEvs);
  const repCounts = countEffects(repEvs);
  const allSteps = [...new Set([...Object.keys(baseCounts), ...Object.keys(repCounts)])].sort();

  const effectDeltas = [];
  for (const stepId of allSteps) {
    const b = baseCounts[stepId] || 0;
    const r = repCounts[stepId] || 0;
    if (b !== r) {
      effectDeltas.push({
        stepId,
        baselineCommits: b,
        replayCommits: r,
        delta: r - b,
        classification: r > b ? "EXTRA_COMMIT" : "DROPPED_COMMIT",
      });
    }
  }

  const baseSeq = baseEvs.filter((e) => COMMITTED_STATUSES.has(e.status)).map((e) => e.stepId);
  const repSeq = repEvs.filter((e) => COMMITTED_STATUSES.has(e.status)).map((e) => e.stepId);
  const sequenceChanged = JSON.stringify(baseSeq) !== JSON.stringify(repSeq);

  const baseInputs = Object.fromEntries(baseEvs.filter((e) => e.inputHash).map((e) => [e.stepId, e.inputHash]));
  const repInputs = Object.fromEntries(repEvs.filter((e) => e.inputHash).map((e) => [e.stepId, e.inputHash]));
  const inputMismatches = [];
  for (const stepId of Object.keys(baseInputs)) {
    if (repInputs[stepId] && repInputs[stepId] !== baseInputs[stepId]) {
      inputMismatches.push({ stepId, baselineHash: baseInputs[stepId], replayHash: repInputs[stepId] });
    }
  }

  const hasDuplication = effectDeltas.some((d) => d.delta > 0) || replayAudit.duplicateEffects.length > 0;
  const hasDrift =
    effectDeltas.length > 0 || sequenceChanged || inputMismatches.length > 0;

  let diffVerdict = "DETERMINISTIC_MATCH";
  if (hasDuplication) diffVerdict = "UNSAFE_DUPLICATION";
  else if (hasDrift) diffVerdict = "NON_DETERMINISTIC_DRIFT";

  const retryAmplification = Number((repEvs.length / Math.max(1, baseEvs.length)).toFixed(2));

  const payload = {
    ok: true,
    service: "replaypulse-x402",
    diffVerdict,
    retryAmplification,
    sequenceChanged,
    baselineSequence: baseSeq,
    replaySequence: repSeq,
    effectDeltas,
    inputMismatches,
    baselineVerdict: baseAudit.verdict,
    replayVerdict: replayAudit.verdict,
    baselineScore: baseAudit.safetyScore,
    replayScore: replayAudit.safetyScore,
  };

  return {
    ...payload,
    diffReceipt: `sha256:${sha256({ diffVerdict, effectDeltas, inputMismatches, baseSeq, repSeq })}`,
    checkedAt: new Date().toISOString(),
  };
}

export function generateRetryFixtures({ scenario = "all", workflowId = "wf-checkout-retry" } = {}) {
  const check = validateFixturesInput({ scenario, workflowId });
  if (!check.ok) throw new Error(check.error);

  const catalog = {
    duplicate_charge: {
      scenario: "duplicate_charge",
      description: "Attempt 1 charges card then times out before ACK; Attempt 2 generates a fresh idempotencyKey and double-charges.",
      trace: {
        workflowId: `${check.workflowId}-dup`,
        requiredEffects: ["reserve_inventory", "charge_card", "send_receipt"],
        expectedSteps: ["reserve_inventory", "charge_card", "send_receipt"],
        minObservedRuns: 2,
        events: [
          { stepId: "reserve_inventory", kind: "db_write", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-res-1", inputHash: "sha256:aaa111" },
          { stepId: "charge_card", kind: "charge", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-chg-1", inputHash: "sha256:bbb222" },
          { stepId: "send_receipt", kind: "email", status: "timeout", attempt: 1, runId: "r1", idempotencyKey: "k-eml-1", inputHash: "sha256:ccc333" },
          { stepId: "charge_card", kind: "charge", status: "committed", attempt: 2, runId: "r1", idempotencyKey: "k-chg-2", inputHash: "sha256:bbb222" },
          { stepId: "send_receipt", kind: "email", status: "committed", attempt: 2, runId: "r1", idempotencyKey: "k-eml-1", inputHash: "sha256:ccc333" },
        ],
      },
      expectedVerdict: "FAIL",
      expectedDuplicates: 1,
      expectedMissing: 0,
      expectedDrift: 0,
    },
    missing_compensation: {
      scenario: "missing_compensation",
      description: "Debit succeeds on attempt 1, downstream mint fails, and required refund_debit never commits.",
      trace: {
        workflowId: `${check.workflowId}-missing`,
        requiredEffects: ["debit_wallet", "refund_debit"],
        expectedSteps: ["debit_wallet", "mint_asset", "refund_debit"],
        minObservedRuns: 2,
        events: [
          { stepId: "debit_wallet", kind: "transfer", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-deb-1", inputHash: "sha256:111aaa" },
          { stepId: "mint_asset", kind: "mint", status: "failed", attempt: 1, runId: "r1", idempotencyKey: "k-mnt-1", inputHash: "sha256:222bbb" },
          { stepId: "mint_asset", kind: "mint", status: "failed", attempt: 2, runId: "r1", idempotencyKey: "k-mnt-1", inputHash: "sha256:222bbb" },
          { stepId: "refund_debit", kind: "refund", status: "pending", attempt: 2, runId: "r1", idempotencyKey: "k-ref-1", inputHash: "sha256:333ccc" },
        ],
      },
      expectedVerdict: "FAIL",
      expectedDuplicates: 0,
      expectedMissing: 1,
      expectedDrift: 0,
    },
    stale_idempotency_key: {
      scenario: "stale_idempotency_key",
      description: "Retry mutates payout amount (inputHash drift) while reusing the same idempotencyKey.",
      trace: {
        workflowId: `${check.workflowId}-drift`,
        requiredEffects: ["usdc_payout"],
        expectedSteps: ["usdc_payout"],
        minObservedRuns: 2,
        events: [
          { stepId: "usdc_payout", kind: "usdc_payout", status: "timeout", attempt: 1, runId: "r1", idempotencyKey: "k-pay-1", inputHash: "sha256:amt100" },
          { stepId: "usdc_payout", kind: "usdc_payout", status: "committed", attempt: 2, runId: "r1", idempotencyKey: "k-pay-1", inputHash: "sha256:amt105" },
        ],
      },
      expectedVerdict: "FAIL",
      expectedDuplicates: 0,
      expectedMissing: 0,
      expectedDrift: 1,
    },
    out_of_order_webhook: {
      scenario: "out_of_order_webhook",
      description: "Notification webhook fires before ledger settlement step completes, causing causality inversion.",
      trace: {
        workflowId: `${check.workflowId}-order`,
        requiredEffects: ["settle_ledger", "emit_webhook"],
        expectedSteps: ["validate_order", "settle_ledger", "emit_webhook"],
        minObservedRuns: 2,
        events: [
          { stepId: "validate_order", kind: "read", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-val-1", inputHash: "sha256:v1" },
          { stepId: "emit_webhook", kind: "webhook", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-wh-1", inputHash: "sha256:w1" },
          { stepId: "settle_ledger", kind: "write", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-stl-1", inputHash: "sha256:s1" },
          { stepId: "validate_order", kind: "read", status: "committed", attempt: 1, runId: "r2", idempotencyKey: "k-val-2", inputHash: "sha256:v1" },
        ],
      },
      expectedVerdict: "FAIL",
      expectedDuplicates: 0,
      expectedMissing: 0,
      expectedDrift: 0,
    },
    clean_idempotent_recovery: {
      scenario: "clean_idempotent_recovery",
      description: "Attempt 1 fails on payment gateway 502; Attempt 2 retries with identical key & input hash and commits cleanly.",
      trace: {
        workflowId: `${check.workflowId}-clean`,
        requiredEffects: ["validate_order", "charge_card", "emit_webhook"],
        expectedSteps: ["validate_order", "charge_card", "emit_webhook"],
        minObservedRuns: 2,
        events: [
          { stepId: "validate_order", kind: "read", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-val-1", inputHash: "sha256:v1" },
          { stepId: "charge_card", kind: "charge", status: "failed", attempt: 1, runId: "r1", idempotencyKey: "k-chg-1", inputHash: "sha256:c1" },
          { stepId: "charge_card", kind: "charge", status: "committed", attempt: 2, runId: "r1", idempotencyKey: "k-chg-1", inputHash: "sha256:c1" },
          { stepId: "emit_webhook", kind: "webhook", status: "committed", attempt: 2, runId: "r1", idempotencyKey: "k-wh-1", inputHash: "sha256:w1" },
        ],
      },
      expectedVerdict: "PASS",
      expectedDuplicates: 0,
      expectedMissing: 0,
      expectedDrift: 0,
    },
  };

  const selected =
    check.scenario === "all" ? Object.values(catalog) : [catalog[check.scenario]];

  return {
    ok: true,
    service: "replaypulse-x402",
    workflowId: check.workflowId,
    scenario: check.scenario,
    count: selected.length,
    fixtures: selected,
    generatedAt: new Date().toISOString(),
  };
}

export function getSampleCheck(scenario = "duplicate_charge") {
  if (scenario === "insufficient_runs") {
    return auditWorkflowReplay({
      workflowId: "wf-single-run-untested",
      requiredEffects: ["charge_card"],
      expectedSteps: ["validate", "charge_card"],
      minObservedRuns: 2,
      events: [
        { stepId: "validate", kind: "read", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-v1", inputHash: "sha256:11" },
        { stepId: "charge_card", kind: "charge", status: "committed", attempt: 1, runId: "r1", idempotencyKey: "k-c1", inputHash: "sha256:22" },
      ],
    });
  }
  const key = scenario === "clean_recovery" ? "clean_idempotent_recovery" : "duplicate_charge";
  const fx = generateRetryFixtures({ scenario: key, workflowId: "sample-checkout" }).fixtures[0];
  return auditWorkflowReplay(fx.trace);
}

export function getSampleDiff() {
  return diffWorkflowReplays({
    baseline: {
      workflowId: "wf-order-baseline",
      events: [
        { stepId: "validate_order", kind: "read", status: "committed", attempt: 1, runId: "base1", idempotencyKey: "k1", inputHash: "sha256:a1" },
        { stepId: "charge_card", kind: "charge", status: "committed", attempt: 1, runId: "base1", idempotencyKey: "k2", inputHash: "sha256:b1" },
        { stepId: "emit_webhook", kind: "webhook", status: "committed", attempt: 1, runId: "base1", idempotencyKey: "k3", inputHash: "sha256:c1" },
      ],
    },
    replay: {
      workflowId: "wf-order-canary",
      events: [
        { stepId: "validate_order", kind: "read", status: "committed", attempt: 1, runId: "rep1", idempotencyKey: "k1", inputHash: "sha256:a1" },
        { stepId: "charge_card", kind: "charge", status: "committed", attempt: 1, runId: "rep1", idempotencyKey: "k2", inputHash: "sha256:b1" },
        { stepId: "charge_card", kind: "charge", status: "committed", attempt: 2, runId: "rep1", idempotencyKey: "k2-retry", inputHash: "sha256:b1" },
        { stepId: "emit_webhook", kind: "webhook", status: "committed", attempt: 2, runId: "rep1", idempotencyKey: "k3", inputHash: "sha256:c1" },
      ],
    },
  });
}

export function getSampleFixtures() {
  return generateRetryFixtures({ scenario: "all", workflowId: "sample-ci-suite" });
}
