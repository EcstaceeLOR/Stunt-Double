import type { Takedown } from "@stunt-double/shared";
import { useEffect, useState } from "react";
import { getReport } from "../api.ts";
import { Foot } from "../design/Foot.tsx";
import { Go } from "../design/Go.tsx";
import type { ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import "../visits/visits.css";
import { mailTo, placesFor } from "./places.ts";
import "./takedown.css";

interface PageProps {
  id: string;
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

/** A report that the person reads, changes and sends. We never send one for them. */
export function TakedownPage({ id, show, onShow }: PageProps) {
  useTitle("Get it taken down");
  const [report, setReport] = useState<Takedown | null>();
  const [text, setText] = useState("");
  const [said, setSaid] = useState("");
  useEffect(() => {
    let here = true;
    void getReport(id).then((found) => {
      if (!here) return;
      setReport(found);
      setText(found?.text ?? "");
    });
    return () => {
      here = false;
    };
  }, [id]);
  const copy = async (words: string, done: string): Promise<void> => {
    const copied = await navigator.clipboard.writeText(words).then(
      () => true,
      () => false,
    );
    setSaid(copied ? done : "Your browser wouldn’t copy it. Select the text and copy it yourself.");
  };

  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main className="past plainly">
        <h1>Get it taken down.</h1>
        {report === undefined && <p>Looking up who can switch it off.</p>}
        {report === null && (
          <p>There’s no report to send. We only write one when we’re sure that it was a scam.</p>
        )}
        {report && (
          <>
            <p>
              {report.practice
                ? "This was one of our own traps, so there’s nobody to report it to. This is what the report would say."
                : "Nothing has been sent. Read the report, change what you like, and send it from your own email."}
            </p>
            <div className="takedown">
              <section className="paper">
                <label htmlFor="report">Your report</label>
                <textarea
                  id="report"
                  value={text}
                  rows={text.split("\n").length + 6}
                  spellCheck={false}
                  onChange={(event) => setText(event.target.value)}
                />
                <p>
                  The addresses are written so that nobody can open them by accident. Your message
                  and anything about you are left out.
                </p>
                <div className="after">
                  <button
                    type="button"
                    className="plain"
                    onClick={() => void copy(text, "The report is copied.")}
                  >
                    Copy the report
                  </button>
                  {!report.practice && (
                    <button
                      type="button"
                      className="plain"
                      onClick={() => void copy(report.page, "Copied. Only paste it into a form.")}
                    >
                      Copy the real address
                    </button>
                  )}
                </div>
                <p role="status">{said}</p>
              </section>
              {!report.practice && (
                <section>
                  <h2>Who can stop it</h2>
                  <ul className="places">
                    {placesFor(report).map(({ name, does, way }) => (
                      <li key={name + does}>
                        <h3>{name}</h3>
                        <p>{does}</p>
                        {"mail" in way ? (
                          <a className="plain" href={mailTo(way.mail, report.subject, text)}>
                            Write to {way.mail}
                          </a>
                        ) : (
                          <a
                            className="plain"
                            href={way.form}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Open {new URL(way.form).hostname.replace(/^www\./, "")}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </>
        )}
        <p>
          <Go to={`/case/${id}`}>Go back to the visit</Go>
        </p>
      </main>
      <Foot />
    </>
  );
}
