import type {
  EvidenceKind,
  Observation,
  PuppetEvent,
  RunId,
  VisitSummary,
} from "@stunt-double/shared";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";
import { checkMedia } from "./media.ts";

export interface RecorderOptions {
  store: CaseStore;
  files: EvidenceFiles;
  runId: RunId;
  /** Something new can be shown. */
  saved: () => void;
  onProblem: (problem: string) => void;
}

const JSON_TYPE = "application/json";

/**
 * Copies what a Double sees to Home while the visit is still going on, so that losing the Double
 * loses only what came after. Everything it sends is checked before it is kept. Pages, steps and
 * videos share one clock, which starts with the visit.
 */
export class Recorder {
  readonly #options: RecorderOptions;
  #saving: Promise<void> = Promise.resolve();

  constructor(options: RecorderOptions) {
    this.#options = options;
  }

  /** Saves a page as soon as it has been seen, before anyone decides what to do on it. */
  page(page: Observation): void {
    const { at, url, title, text, events, screenshot } = page;
    if (screenshot)
      this.#save("screenshot", at, "image/jpeg", () => Buffer.from(screenshot, "base64"));
    this.#save("page_text", at, JSON_TYPE, () => asJson({ url, title, text }));
    if (events.length > 0) this.#save("events", at, JSON_TYPE, () => asJson(events));
  }

  /** Fetches the videos. A visit without them still has its pages. */
  async videos(
    { recordings }: VisitSummary,
    fetchVideo: (file: string) => Promise<Uint8Array>,
  ): Promise<void> {
    for (const { file, at } of recordings) {
      try {
        const video = await fetchVideo(file);
        this.#save("video", at, "video/webm", () => video);
      } catch (error) {
        this.#options.onProblem(`${file} was not saved: ${String(error)}`);
      }
    }
    await this.done();
  }

  /** Resolves when everything so far is on disk. */
  done(): Promise<void> {
    return this.#saving;
  }

  /** One at a time, so that things are kept in the order they were seen. */
  #save(kind: EvidenceKind, at: number, mediaType: string, content: () => Uint8Array): void {
    const { store, files, runId, saved, onProblem } = this.#options;
    this.#saving = this.#saving
      .then(async () => {
        const bytes = content();
        const problem = checkMedia(mediaType, bytes);
        if (problem) throw new Error(problem);
        const file = await files.put(bytes);
        store.addEvidence({ runId, stepId: null, kind, at, mediaType, ...file });
        saved();
      })
      .catch((error: unknown) => {
        onProblem(`A ${kind} was not saved: ${String(error)}`);
      });
  }
}

const asJson = (value: { url: string; title: string; text: string } | PuppetEvent[]) =>
  Buffer.from(JSON.stringify(value));
