import { randomBytes } from "node:crypto";
import type { CaseId, EvidenceId, RunId, SignalId, StepId } from "@stunt-double/shared";

// 16 random bytes make an id that cannot be guessed, written as 22 URL-safe characters.
const random = () => randomBytes(16).toString("base64url");

export const newCaseId = (): CaseId => `case_${random()}`;
export const newRunId = (): RunId => `run_${random()}`;
export const newStepId = (): StepId => `step_${random()}`;
export const newEvidenceId = (): EvidenceId => `ev_${random()}`;
export const newSignalId = (): SignalId => `sig_${random()}`;
