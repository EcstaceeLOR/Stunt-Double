import type { CaseId, Clip, Evidence } from "@stunt-double/shared";
import { narrate } from "@stunt-double/shared/narration";
import type { Log } from "../log.ts";
import { mainRun } from "../signals/main-run.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";
import type { Speak } from "./deepgram.ts";

const AT_ONCE = 4;
/** After a failure, nobody has to wait for the next one for a while. */
const REST_MS = 5 * 60_000;

const isMp3 = (file: Uint8Array) =>
  Buffer.from(file.subarray(0, 3)).toString("latin1") === "ID3" ||
  (file[0] === 0xff && ((file[1] ?? 0) & 0xe0) === 0xe0);

export interface VoicesOptions {
  store: CaseStore;
  files: EvidenceFiles;
  /** Left out where there is nothing to speak with. The browser then uses a voice of its own. */
  speak?: Speak;
  log: Log;
}

/** Gives a finished visit its voice: one clip for each step, made once and then kept with it. */
export class Voices {
  readonly #options: VoicesOptions;
  readonly #making = new Map<CaseId, Promise<Clip[]>>();
  #restingUntil = 0;

  constructor(options: VoicesOptions) {
    this.#options = options;
  }

  /** People who ask at the same time share the work, so nothing is paid for twice. */
  of(id: CaseId): Promise<Clip[]> {
    const going = this.#making.get(id);
    if (going) return going;
    const work = this.#clips(id)
      .catch((error: unknown) => {
        this.#restingUntil = Date.now() + REST_MS;
        this.#options.log.warn(`${id} stays without a voice: ${String(error)}`);
        return [];
      })
      .finally(() => this.#making.delete(id));
    this.#making.set(id, work);
    return work;
  }

  async #clips(id: CaseId): Promise<Clip[]> {
    const { store, files, speak } = this.#options;
    const verdict = store.verdict(id);
    const run = mainRun(store, store.runs(id));
    if (!run || !verdict) return [];
    const steps = store.steps(run.id);
    const lines = narrate({ run: { persona: run.persona, steps }, verdict });
    const asClips = (voices: Evidence[]): Clip[] =>
      voices.map(({ id, stepId, said }) => ({ id, stepId, said: said ?? "" }));

    // Clips from before the words were changed no longer match what is written on the screen.
    const kept = store.evidence(run.id).filter(({ kind }) => kind === "voice");
    const fitting = steps.map(({ id }, n) =>
      kept.find((clip) => clip.stepId === id && clip.said === lines[n]),
    );
    if (fitting.every((clip) => clip !== undefined)) return asClips(fitting);
    if (!speak || Date.now() < this.#restingUntil) return [];

    const spoken: Uint8Array[] = [];
    const next = lines.entries();
    // All of them or none, because a voice that changes half way is worse than another voice.
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (const [n, line] of next) {
          const clip = await speak(line);
          if (!isMp3(clip)) throw new Error("What came back is not an MP3");
          spoken[n] = clip;
        }
      }),
    );
    const saved = await Promise.all(spoken.map((clip) => files.put(clip)));
    return asClips(
      steps.flatMap(({ id: stepId, at }, n) => {
        const file = saved[n];
        if (!file) return [];
        const about = { runId: run.id, stepId, at, said: lines[n] ?? null };
        return store.addEvidence({ ...about, ...file, kind: "voice", mediaType: "audio/mpeg" });
      }),
    );
  }
}
