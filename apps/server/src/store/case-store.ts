import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import {
  canMove,
  Case,
  CaseId,
  type CaseStatus,
  Evidence,
  type EvidenceId,
  type Persona,
  Run,
  type RunId,
  Signal,
  type Stage,
  StageEntry,
  Step,
  type StopReason,
  Verdict,
} from "@stunt-double/shared";
import { transaction } from "./database.ts";
import { newCaseId, newEvidenceId, newRunId, newSignalId, newStepId } from "./ids.ts";

type Row = Record<string, SQLOutputValue>;

export class IllegalMoveError extends Error {
  override name = "IllegalMoveError";
  constructor(from: CaseStatus, to: CaseStatus) {
    super(`A case cannot move from ${from} to ${to}`);
  }
}

export class NotFoundError extends Error {
  override name = "NotFoundError";
}

const json = (value: SQLOutputValue | undefined): unknown => JSON.parse(String(value));

const toCase = (r: Row): Case =>
  Case.parse({
    id: r["id"],
    status: r["status"],
    url: r["url"],
    message: r["message"],
    failureReason: r["failure_reason"],
    createdAt: r["created_at"],
    updatedAt: r["updated_at"],
  });

const toRun = (r: Row): Run =>
  Run.parse({
    id: r["id"],
    caseId: r["case_id"],
    attempt: r["attempt"],
    doubleName: r["double_name"],
    templateVersion: r["template_version"],
    persona: json(r["persona"] ?? "null"),
    stopReason: r["stop_reason"],
    startedAt: r["started_at"],
    finishedAt: r["finished_at"],
  });

const toStep = (r: Row): Step =>
  Step.parse({
    id: r["id"],
    runId: r["run_id"],
    index: r["step_index"],
    at: r["at"],
    note: r["note"],
    action: r["action"],
    pageUrl: r["page_url"],
    pageTitle: r["page_title"],
    requested: json(r["requested"]),
    handedOver: json(r["handed_over"]),
    speaksToAi: r["speaks_to_ai"] === 1,
    blockedBy: r["blocked_by"],
    target: json(r["target"] ?? "null"),
  });

const toEvidence = (r: Row): Evidence =>
  Evidence.parse({
    id: r["id"],
    runId: r["run_id"],
    stepId: r["step_id"],
    kind: r["kind"],
    sha256: r["sha256"],
    mediaType: r["media_type"],
    bytes: r["bytes"],
    at: r["at"],
    said: r["said"],
  });

const toSignal = (r: Row): Signal =>
  Signal.parse({
    id: r["id"],
    caseId: r["case_id"],
    stepId: r["step_id"],
    kind: r["kind"],
    state: r["state"],
    summary: r["summary"],
    source: r["source"],
  });

const toVerdict = (r: Row): Verdict =>
  Verdict.parse({
    caseId: r["case_id"],
    outcome: r["outcome"],
    headline: r["headline"],
    claims: json(r["claims"]),
    turningPoint: r["turning_point"],
    createdAt: r["created_at"],
  });

/** The only code that reads or writes cases. Everything is validated on the way in and out. */
export class CaseStore {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  createCase(input: {
    url: string;
    message?: string | null;
    visitor?: { id: string; network: string };
    target?: string;
    language?: string;
  }): Case {
    const at = this.#now();
    const created = Case.parse({
      id: newCaseId(),
      status: "received",
      url: input.url,
      message: input.message ?? null,
      failureReason: null,
      createdAt: at,
      updatedAt: at,
    });
    transaction(this.#db, () => {
      this.#db
        .prepare(
          "INSERT INTO cases (id, status, url, message, created_at, updated_at, visitor, network, target, language) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          created.id,
          created.status,
          created.url,
          created.message,
          at,
          at,
          input.visitor?.id ?? null,
          input.visitor?.network ?? null,
          input.target ?? null,
          input.language ?? "en",
        );
      this.#recordMove(created.id, null, created.status, at);
    });
    return created;
  }

  /** What the person who asked reads. */
  languageOf(id: CaseId): string {
    const row = this.#db.prepare("SELECT language FROM cases WHERE id = ?").get(id);
    return String(row?.["language"] ?? "en");
  }

  /** How many cases were made since a moment, by one browser or network, or about one site. */
  casesSince(
    time: number,
    by: { visitor: string } | { network: string } | { target: string },
  ): number {
    const [column, value] =
      "visitor" in by
        ? ["visitor", by.visitor]
        : "network" in by
          ? ["network", by.network]
          : ["target", by.target];
    const row = this.#db
      .prepare(`SELECT count(*) AS n FROM cases WHERE ${column} = ? AND created_at >= ?`)
      .get(value, time);
    return Number(row?.["n"]);
  }

  /** The case this browser started that is not over yet, if there is one. */
  unfinishedFor(visitor: string): CaseId | null {
    const row = this.#db
      .prepare(
        "SELECT id FROM cases WHERE visitor = ? AND status NOT IN ('ready', 'failed', 'cancelled') ORDER BY created_at DESC LIMIT 1",
      )
      .get(visitor);
    return row ? CaseId.parse(row["id"]) : null;
  }

  getCase(id: CaseId): Case {
    const row = this.#db.prepare("SELECT * FROM cases WHERE id = ?").get(id);
    if (!row) throw new NotFoundError("No such case");
    return toCase(row);
  }

  casesByStatus(status: CaseStatus): Case[] {
    return this.#db
      .prepare("SELECT * FROM cases WHERE status = ? ORDER BY created_at, rowid")
      .all(status)
      .map(toCase);
  }

  moveCase(id: CaseId, to: CaseStatus, failureReason: string | null = null): Case {
    return transaction(this.#db, () => {
      const { status: from } = this.getCase(id);
      if (!canMove(from, to)) throw new IllegalMoveError(from, to);
      const at = this.#now();
      this.#db
        .prepare("UPDATE cases SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ?")
        .run(to, failureReason, at, id);
      this.#recordMove(id, from, to, at);
      return this.getCase(id);
    });
  }

  caseHistory(id: CaseId): { from: string | null; to: string; at: number }[] {
    return this.#db
      .prepare("SELECT * FROM case_history WHERE case_id = ? ORDER BY rowid")
      .all(id)
      .map((r) => ({
        from: r["from_status"] === null ? null : String(r["from_status"]),
        to: String(r["to_status"]),
        at: Number(r["at"]),
      }));
  }

  /** Removes a case and everything recorded about it. Files are released by the evidence store. */
  deleteCase(id: CaseId): void {
    this.#db.prepare("DELETE FROM cases WHERE id = ?").run(id);
    // Otherwise it would live on in SQLite's journal for a while.
    this.#db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  }

  /** Whether any visit still has this file. */
  usesFile(sha256: string): boolean {
    return (
      this.#db.prepare("SELECT 1 FROM evidence WHERE sha256 = ? LIMIT 1").get(sha256) !== undefined
    );
  }

  /** Cases last touched before a moment. */
  casesBefore(time: number): CaseId[] {
    return this.#db
      .prepare("SELECT id FROM cases WHERE updated_at < ?")
      .all(time)
      .map((r) => CaseId.parse(r["id"]));
  }

  /** The cases one browser started, newest first. */
  casesOf(visitor: string): Case[] {
    return this.#db
      .prepare("SELECT * FROM cases WHERE visitor = ? ORDER BY created_at DESC, rowid DESC")
      .all(visitor)
      .map(toCase);
  }

  isBy(id: CaseId, visitor: string | null): boolean {
    const row = this.#db.prepare("SELECT visitor FROM cases WHERE id = ?").get(id);
    return visitor !== null && row?.["visitor"] === visitor;
  }

  startRun(
    caseId: CaseId,
    double: { name: string; templateVersion: string; persona: Persona | null },
  ): Run {
    const attempt = this.runs(caseId).length + 1;
    const run = Run.parse({
      id: newRunId(),
      caseId,
      attempt,
      doubleName: double.name,
      templateVersion: double.templateVersion,
      persona: double.persona,
      stopReason: null,
      startedAt: this.#now(),
      finishedAt: null,
    });
    this.#db
      .prepare(
        "INSERT INTO runs (id, case_id, attempt, double_name, template_version, persona, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        run.id,
        caseId,
        attempt,
        run.doubleName,
        run.templateVersion,
        run.persona && JSON.stringify(run.persona),
        run.startedAt,
      );
    return run;
  }

  /** Records why a run stopped. The first reason wins, so later clean-up cannot rewrite it. */
  finishRun(id: RunId, reason: StopReason): Run {
    this.#db
      .prepare(
        "UPDATE runs SET stop_reason = ?, finished_at = ? WHERE id = ? AND finished_at IS NULL",
      )
      .run(reason, this.#now(), id);
    return this.getRun(id);
  }

  getRun(id: RunId): Run {
    const row = this.#db.prepare("SELECT * FROM runs WHERE id = ?").get(id);
    if (!row) throw new NotFoundError("No such run");
    return toRun(row);
  }

  /** The run that made a Double of this name. */
  runOn(doubleName: string): Run | null {
    const row = this.#db.prepare("SELECT * FROM runs WHERE double_name = ?").get(doubleName);
    return row ? toRun(row) : null;
  }

  runs(caseId: CaseId): Run[] {
    return this.#db
      .prepare("SELECT * FROM runs WHERE case_id = ? ORDER BY attempt")
      .all(caseId)
      .map(toRun);
  }

  /** The newest first. */
  lastRuns(count: number): Run[] {
    return this.#db
      .prepare("SELECT * FROM runs ORDER BY started_at DESC, rowid DESC LIMIT ?")
      .all(count)
      .map(toRun);
  }

  runsSince(time: number): Run[] {
    return this.#db.prepare("SELECT * FROM runs WHERE started_at >= ?").all(time).map(toRun);
  }

  unfinishedRuns(): Run[] {
    return this.#db.prepare("SELECT * FROM runs WHERE finished_at IS NULL").all().map(toRun);
  }

  addStage(runId: RunId, stage: Stage): void {
    this.#db
      .prepare("INSERT INTO run_stages (run_id, stage, at) VALUES (?, ?, ?)")
      .run(runId, stage, this.#now());
  }

  stages(runId: RunId): StageEntry[] {
    return this.#db
      .prepare("SELECT stage, at FROM run_stages WHERE run_id = ? ORDER BY rowid")
      .all(runId)
      .map((r) => StageEntry.parse({ stage: r["stage"], at: r["at"] }));
  }

  addStep(input: Omit<Step, "id" | "index">): Step {
    const index = this.steps(input.runId).length;
    const step = Step.parse({ ...input, id: newStepId(), index });
    this.#db
      .prepare(
        "INSERT INTO steps (id, run_id, step_index, at, note, action, page_url, page_title, requested, handed_over, blocked_by, target, speaks_to_ai) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        step.id,
        step.runId,
        index,
        step.at,
        step.note,
        step.action,
        step.pageUrl,
        step.pageTitle,
        JSON.stringify(step.requested),
        JSON.stringify(step.handedOver),
        step.blockedBy,
        step.target && JSON.stringify(step.target),
        Number(step.speaksToAi),
      );
    return step;
  }

  steps(runId: RunId): Step[] {
    return this.#db
      .prepare("SELECT * FROM steps WHERE run_id = ? ORDER BY step_index")
      .all(runId)
      .map(toStep);
  }

  addEvidence(input: Omit<Evidence, "id" | "said"> & { said?: string | null }): Evidence {
    const item = Evidence.parse({ said: null, ...input, id: newEvidenceId() });
    this.#db
      .prepare(
        "INSERT INTO evidence (id, run_id, step_id, kind, sha256, media_type, bytes, at, said) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        item.id,
        item.runId,
        item.stepId,
        item.kind,
        item.sha256,
        item.mediaType,
        item.bytes,
        item.at,
        item.said,
      );
    return item;
  }

  getEvidence(id: EvidenceId): Evidence {
    const row = this.#db.prepare("SELECT * FROM evidence WHERE id = ?").get(id);
    if (!row) throw new NotFoundError("No such evidence");
    return toEvidence(row);
  }

  evidence(runId: RunId): Evidence[] {
    return this.#db
      .prepare("SELECT * FROM evidence WHERE run_id = ? ORDER BY at, rowid")
      .all(runId)
      .map(toEvidence);
  }

  addSignal(input: Omit<Signal, "id">): Signal {
    const signal = Signal.parse({ ...input, id: newSignalId() });
    this.#db
      .prepare(
        "INSERT INTO signals (id, case_id, step_id, kind, state, summary, source) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        signal.id,
        signal.caseId,
        signal.stepId,
        signal.kind,
        signal.state,
        signal.summary,
        signal.source,
      );
    return signal;
  }

  /** Clears the way for judging a case again. */
  forgetSignals(caseId: CaseId): void {
    this.#db.prepare("DELETE FROM signals WHERE case_id = ?").run(caseId);
  }

  signals(caseId: CaseId): Signal[] {
    return this.#db
      .prepare("SELECT * FROM signals WHERE case_id = ? ORDER BY rowid")
      .all(caseId)
      .map(toSignal);
  }

  /** Refuses any claim whose evidence is not part of this case. */
  saveVerdict(input: Omit<Verdict, "createdAt">): Verdict {
    const verdict = Verdict.parse({ ...input, createdAt: this.#now() });
    const known = new Set<string>([
      ...this.runs(verdict.caseId).flatMap((run) => this.steps(run.id).map((step) => step.id)),
      ...this.signals(verdict.caseId).map((signal) => signal.id),
    ]);
    const cited = verdict.claims.flatMap((claim) => claim.evidence);
    if (verdict.turningPoint) cited.push(verdict.turningPoint);
    const missing = cited.filter((ref) => !known.has(ref));
    if (missing.length > 0) {
      throw new Error(`The verdict cites evidence that is not in this case: ${missing.join(", ")}`);
    }
    this.#db
      .prepare(
        "INSERT OR REPLACE INTO verdicts (case_id, outcome, headline, claims, turning_point, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        verdict.caseId,
        verdict.outcome,
        verdict.headline,
        JSON.stringify(verdict.claims),
        verdict.turningPoint,
        verdict.createdAt,
      );
    return verdict;
  }

  verdict(caseId: CaseId): Verdict | null {
    const row = this.#db.prepare("SELECT * FROM verdicts WHERE case_id = ?").get(caseId);
    return row ? toVerdict(row) : null;
  }

  #recordMove(id: CaseId, from: CaseStatus | null, to: CaseStatus, at: number): void {
    this.#db
      .prepare("INSERT INTO case_history (case_id, from_status, to_status, at) VALUES (?, ?, ?, ?)")
      .run(id, from, to, at);
  }
}
