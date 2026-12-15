export function buildClimateAuditRequest({ runId, startedMs, finishedMs, results, error }) {
  return {
    runId,
    slot: "climate",
    startedMs,
    finishedMs,
    results,
    ...(error === undefined ? {} : { error: String(error).slice(0, 500) }),
  };
}
