import { practiceAddress, PRACTICE_MESSAGES } from "@stunt-double/shared/practice";
import { TAGLINE } from "@stunt-double/shared/product";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type SubmitEvent,
} from "react";
import { send, type Sent } from "../api.ts";
import type { ShowTime } from "../design/palette.ts";
import { Foot } from "../design/Foot.tsx";
import { useCalm } from "../design/settings.ts";
import { Top } from "../design/Top.tsx";
import { type SharedIn, takeShared } from "../phone/worker.ts";
import { goTo } from "../route.ts";
import { startShow, type Show } from "../show/show.ts";
import { signInAt } from "../visits/AccountBox.tsx";
import { isMirrored, say } from "../words/language.ts";
import { readPicture } from "./picture.ts";
import { rideTo, stopRiding } from "./ride-to.ts";
import { SCENES } from "./story.ts";
import "./home.css";

export function Home({ show, onShow }: { show: ShowTime; onShow: (show: ShowTime) => void }) {
  const ride = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const traps = useRef<HTMLButtonElement>(null);
  const cue = useRef<HTMLButtonElement>(null);
  const running = useRef<Show>(null);
  const firstShow = useRef(show);
  const calm = useCalm();
  const [note, setNote] = useState<
    Exclude<Sent, { to: "case" }> | { to: "try" | "picked" | "reading" | "read" }
  >();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const [track, stage, panels] = [ride.current, canvas.current, words.current];
    if (!track || !stage || !panels) return;
    running.current = startShow({
      canvas: stage,
      show: firstShow.current,
      calm,
      apart: () => track.classList.contains("long"),
      progress: () => {
        if (track.classList.contains("long")) return 0;
        const { top, height } = track.getBoundingClientRect();
        const far = height - stage.clientHeight;
        return far > 0 ? Math.min(1, Math.max(0, -top / far)) * SCENES.length : 0;
      },
      onMove: (at) => {
        // The words slide past like boards beside the track.
        if (cue.current) cue.current.hidden = at > 3.6;
        for (const [n, panel] of [...panels.children].entries()) {
          const away = n - at;
          (panel as HTMLElement).style.transform =
            `translate3d(${(away * (isMirrored ? -112 : 112)).toFixed(3)}%, 0, 0)`;
        }
      },
    });
    return () => running.current?.stop();
  }, [calm]);

  // Zoomed in, or with large letters, the words may need more room than one screen has.
  useLayoutEffect(() => {
    const [track, stage, panels] = [ride.current, canvas.current, words.current];
    if (!track || !stage || !panels) return;
    const measure = (): void => {
      track.classList.remove("long");
      const long = [...panels.children].some((panel) => panel.scrollHeight > stage.clientHeight);
      track.classList.toggle("long", long);
    };
    measure();
    void document.fonts.ready.then(measure);
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, [note]);

  useEffect(() => {
    firstShow.current = show;
    running.current?.setShow(show);
  }, [show]);

  useEffect(() => stopRiding, []);

  const rideAll = (): void => {
    if (ride.current)
      rideTo(ride.current.offsetTop + ride.current.offsetHeight - innerHeight, 11_000);
  };
  /** Rides to the scene that has just been given focus, so the keyboard never lands out of sight. */
  const follow = (event: FocusEvent<HTMLDivElement>): void => {
    const [track, stage] = [ride.current, canvas.current];
    // When the words are one long page, the browser brings them into view by itself.
    if (!track || !stage || track.classList.contains("long")) return;
    const scene = [...event.currentTarget.children].findIndex((panel) =>
      panel.contains(event.target),
    );
    const screen = (track.offsetHeight - stage.clientHeight) / SCENES.length;
    const to = track.offsetTop + scene * screen;
    if (Math.abs(to - scrollY) > screen / 2) rideTo(to, 1600);
  };
  const start = async (link?: string): Promise<void> => {
    const text = box.current?.value.trim();
    if (!text) {
      setNote({ to: "problem", message: "Paste the message or link first." });
      box.current?.focus();
      return;
    }
    setBusy(true);
    running.current?.flip();
    const sent = await send(text, link);
    if (sent.to === "case") {
      goTo(`/case/${sent.id}`);
      return;
    }
    setBusy(false);
    setNote(sent);
  };
  const read = async (file: File | undefined): Promise<void> => {
    if (!file || !box.current) return;
    setNote({ to: "reading" });
    const reading = await readPicture(file);
    if ("problem" in reading) {
      setNote({ to: "problem", message: reading.problem });
      return;
    }
    box.current.value = reading.text;
    box.current.focus();
    setNote({ to: "read" });
  };
  /** From the phone's share menu. A message sets off at once, and a picture is looked at first. */
  const takeIn = useEffectEvent(async (shared: SharedIn): Promise<void> => {
    if (!box.current) return;
    if (shared.picture && !/\w\.\w/.test(shared.text)) {
      await read(shared.picture);
      return;
    }
    box.current.value = shared.text;
    await start();
  });
  useEffect(() => {
    void takeShared().then((shared) => (shared ? takeIn(shared) : undefined));
  }, []);
  const tryOne = (text: string): void => {
    if (!box.current) return;
    box.current.value = text;
    // There is nothing left to type, and on a phone the box would bring up the keyboard.
    go.current?.focus({ preventScroll: true });
    setNote({ to: "picked" });
  };
  const closeTraps = (): void => {
    setNote(undefined);
    traps.current?.focus({ preventScroll: true });
  };
  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!busy) void start();
  };
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  return (
    <>
      <Top
        show={show}
        onShow={onShow}
        onHome={() => {
          setNote(undefined);
          rideTo(0, 900);
        }}
      />
      <main>
        <section className="ride" ref={ride} aria-label="What the Double does">
          <div className="stage">
            <canvas ref={canvas} aria-hidden="true" />
            <div className="words" ref={words} onFocus={follow}>
              <div className="panel">
                <h1>
                  {say(TAGLINE)
                    .split(" ")
                    .map((word, n) => (
                      <span
                        key={n}
                        translate="no"
                        style={{ animationDelay: `${(n * 0.07).toFixed(2)}s` }}
                      >
                        {word}{" "}
                      </span>
                    ))}
                </h1>
                <p className="intro">
                  Got a link or message you don’t trust? Let Stunt Double take the risk for you. Our
                  Double taps the link and films what happens.
                </p>
                <form onSubmit={submit} noValidate>
                  <textarea
                    id="message"
                    ref={box}
                    rows={1}
                    aria-label="Message or link"
                    aria-describedby="message-note"
                    aria-invalid={note?.to === "problem"}
                    placeholder="Paste the message or link"
                    onKeyDown={sendOnEnter}
                    onChange={() => setNote(undefined)}
                    onPaste={(event) => {
                      const [file] = event.clipboardData.files;
                      if (!file) return;
                      event.preventDefault();
                      void read(file);
                    }}
                  />
                  <button
                    className={note?.to === "picked" ? "go hop" : "go"}
                    ref={go}
                    aria-disabled={busy}
                  >
                    {busy ? "Sending the Double" : "Send the Double"}
                  </button>
                </form>
                <div className="others">
                  <label>
                    Use a picture
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      aria-label="Use a screenshot or a photo of a QR code"
                      onChange={(event) => {
                        const input = event.currentTarget;
                        void read(input.files?.[0]);
                        // So that the same picture can be picked again.
                        input.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    ref={traps}
                    aria-expanded={note?.to === "try"}
                    onClick={() => setNote(note?.to === "try" ? undefined : { to: "try" })}
                  >
                    Try one of our traps
                  </button>
                </div>
                {note?.to === "try" && (
                  <div
                    className="traps"
                    role="group"
                    aria-label="Our own traps"
                    onKeyDown={(event) => {
                      if (event.key === "Escape") closeTraps();
                    }}
                  >
                    <p>We built these ourselves. Only our Doubles can open them.</p>
                    <button
                      type="button"
                      className="close"
                      aria-label="Close"
                      onClick={closeTraps}
                    />
                    <div>
                      {PRACTICE_MESSAGES.map(({ name, site, message }) => (
                        <button
                          type="button"
                          key={site}
                          onClick={() => tryOne(`${message} ${practiceAddress(site)}`)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div id="message-note" className="note" role="status">
                  {note?.to === "problem" && (
                    <div className="choose">
                      <p>{note.message}</p>
                      {note.visit && (
                        <button
                          type="button"
                          className="plain"
                          onClick={() => goTo(`/case/${note.visit ?? ""}`)}
                        >
                          Go to that visit
                        </button>
                      )}
                      {note.signIn && (
                        <a className="plain" href={signInAt("/")}>
                          Sign in
                        </a>
                      )}
                    </div>
                  )}
                  {note?.to === "reading" && <p>Reading your picture.</p>}
                  {note?.to === "read" && (
                    <p>This is what the picture says. Check it, then send the Double.</p>
                  )}
                  {note?.to === "choose" && (
                    <div className="choose">
                      <p>There’s more than one link in that. Which one should the Double tap?</p>
                      {note.links.map((link) => (
                        <button
                          type="button"
                          className="plain"
                          key={link}
                          disabled={busy}
                          onClick={() => void start(link)}
                        >
                          {link}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              {SCENES.map((scene, n) => (
                <div className="panel" key={scene.title}>
                  <h2>{scene.title}</h2>
                  <p>{scene.text}</p>
                  {n === SCENES.length - 1 && (
                    <button
                      type="button"
                      className="go"
                      onClick={() =>
                        box.current?.focus({
                          preventScroll: !ride.current?.classList.contains("long"),
                        })
                      }
                    >
                      Check a message
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" className="cue" ref={cue} onClick={rideAll}>
              Ride along
            </button>
          </div>
        </section>
      </main>
      <Foot />
    </>
  );
}
