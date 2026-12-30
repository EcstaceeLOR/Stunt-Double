import type { Proof } from "@stunt-double/shared";
import { KEEP_DAYS } from "@stunt-double/shared/outside";
import { useEffect, useState } from "react";
import { getProof, makeProof, takeBackProof } from "../api.ts";
import { CAN_SEND, passOn } from "../share/pass-on.ts";

/** An evidence file to pass on. It isn’t made, and goes nowhere, until the person asks for it. */
export function ProofFile({ id, practice }: { id: string; practice: boolean }) {
  const [proof, setProof] = useState<Proof | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  useEffect(() => {
    let here = true;
    void getProof(id).then((found) => {
      if (here) setProof(found);
    });
    return () => {
      here = false;
    };
  }, [id]);
  if (!proof || (!proof.can && !proof.id)) return null;

  const url = proof.id && `${location.origin}/proof/${proof.id}`;
  const make = async (): Promise<void> => {
    setBusy(true);
    setSaid("");
    const made = await makeProof(id);
    if (made) setProof(made);
    else setSaid("We can’t make it right now. Try again in a few minutes.");
    setBusy(false);
  };
  const takeBack = async (): Promise<void> => {
    setBusy(true);
    const gone = await takeBackProof(id);
    if (gone) setProof({ ...proof, id: null });
    setSaid(
      gone
        ? "The link is off, and nobody can open the file any more."
        : "That didn’t work. Try again in a minute.",
    );
    setBusy(false);
  };
  return (
    <section className="reasons">
      <h2>Proof for your bank or the police.</h2>
      <p className="film-note">
        One PDF with the address, the times and a picture of every step. You get a link that opens
        without an account.
      </p>
      {practice && (
        <p className="film-note">
          This was one of our own traps, so every page says that it’s only practice. Don’t send it
          to anyone.
        </p>
      )}
      <div className="after proof">
        {url ? (
          <>
            <input
              readOnly
              value={url}
              aria-label="Link to the evidence file"
              onFocus={(event) => event.target.select()}
            />
            <button
              type="button"
              className="go"
              onClick={() => {
                void passOn(url).then((how) => {
                  if (how) setSaid("Copied. Paste it wherever they ask for proof.");
                });
              }}
            >
              {CAN_SEND ? "Send it" : "Copy the link"}
            </button>
            <a className="plain" href={url} target="_blank" rel="noopener noreferrer">
              Open it
            </a>
            <button type="button" className="plain" disabled={busy} onClick={() => void takeBack()}>
              Take it back
            </button>
          </>
        ) : (
          <button type="button" className="plain" disabled={busy} onClick={() => void make()}>
            {busy ? "Packing it" : "Make the evidence file"}
          </button>
        )}
      </div>
      {url && (
        <p className="film-note">
          It’s locked and kept at Box. Anyone with this link can open it, until you take it back or
          delete this visit. After {KEEP_DAYS} days it’s gone.
        </p>
      )}
      <p role="status">{said}</p>
    </section>
  );
}
