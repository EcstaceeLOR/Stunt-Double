import { language, say } from "../words/language.ts";

/** Long enough to read a line and to see what was typed. */
const timeToRead = (line: string): number => Math.max(1700, 600 + line.split(/\s+/).length * 240);

const BREATH_MS = 250;

/** What one way of saying a line came to. If it didn’t work, the next one is tried. */
type Said = Promise<boolean>;

const whenStopped = (signal: AbortSignal, stop: () => void): void => {
  if (signal.aborted) stop();
  else signal.addEventListener("abort", stop, { once: true });
};

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    whenStopped(signal, () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Only voices that live on the device. Others would send the words to someone else to be read. */
const ownVoice = (): SpeechSynthesisVoice | undefined => {
  if (!("speechSynthesis" in window)) return undefined;
  const voices = speechSynthesis
    .getVoices()
    .filter(({ localService, lang }) => localService && lang.startsWith(language));
  return voices.find(({ lang }) => lang.replace("_", "-") === "en-GB") ?? voices[0];
};

/** Not every device can speak every language. Then the film has only its captions. */
export const canSpeak = (): boolean => ownVoice() !== undefined;

/** Reads a film out loud, line by line. */
export class Narrator {
  readonly #audio = new Audio();

  constructor() {
    // Browsers only start to look for voices once somebody has asked.
    ownVoice();
  }

  /** Phones only let a page make a sound if it started doing so while a button was pressed. */
  unlock(): void {
    this.#audio.load();
  }

  /**
   * Says one line and waits until it has been said. Without sound, or if no voice works, it waits
   * for as long as the line takes to read, so the film goes on either way.
   */
  async say(
    english: string,
    { sound, clip, signal }: { sound: boolean; clip: string | undefined; signal: AbortSignal },
  ): Promise<void> {
    if (signal.aborted) return;
    const line = say(english);
    const spoken =
      sound && ((clip && (await this.#play(clip, signal))) || (await this.#read(line, signal)));
    await pause(spoken ? BREATH_MS : timeToRead(line), signal);
  }

  #play(clip: string, signal: AbortSignal): Said {
    const audio = this.#audio;
    return new Promise((resolve) => {
      audio.onended = () => {
        resolve(true);
      };
      audio.onerror = () => {
        resolve(false);
      };
      whenStopped(signal, () => {
        audio.pause();
        resolve(true);
      });
      audio.src = clip;
      audio.play().catch(() => {
        resolve(signal.aborted);
      });
    });
  }

  #read(line: string, signal: AbortSignal): Said {
    const voice = ownVoice();
    if (!voice || signal.aborted) return Promise.resolve(signal.aborted);
    speechSynthesis.cancel();
    const words = new SpeechSynthesisUtterance(line);
    words.voice = voice;
    words.lang = voice.lang;
    return new Promise((resolve) => {
      const done = (worked: boolean): void => {
        clearTimeout(silent);
        resolve(worked);
      };
      // Some browsers promise to speak and then never do.
      const silent = setTimeout(done, 2000, false);
      words.onstart = () => {
        clearTimeout(silent);
      };
      words.onend = () => {
        done(true);
      };
      words.onerror = () => {
        done(signal.aborted);
      };
      whenStopped(signal, () => {
        speechSynthesis.cancel();
        done(true);
      });
      speechSynthesis.speak(words);
    });
  }
}
