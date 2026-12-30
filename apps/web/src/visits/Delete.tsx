import { useState } from "react";

interface DeleteProps {
  /** What the button says, such as “Delete this visit”. */
  label: string;
  sure: string;
  /** What the second button says. */
  button?: string;
  /** Says whether it worked. */
  onDelete: () => Promise<boolean>;
}

/** Asks once more, because nothing can bring it back. */
export function Delete({ label, sure, button = "Delete", onDelete }: DeleteProps) {
  const [step, setStep] = useState<"idle" | "sure" | "busy" | "failed">("idle");
  if (step === "idle" || step === "failed")
    return (
      <>
        <button type="button" className="plain" onClick={() => setStep("sure")}>
          {label}
        </button>
        {step === "failed" && <p role="alert">That didn’t work. Try again in a minute.</p>}
      </>
    );
  const remove = async (): Promise<void> => {
    setStep("busy");
    setStep((await onDelete()) ? "idle" : "failed");
  };
  return (
    <div className="sure" role="group" aria-label={sure}>
      <p>{sure}</p>
      <button type="button" className="go" disabled={step === "busy"} onClick={() => void remove()}>
        {step === "busy" ? "One moment" : button}
      </button>
      <button type="button" className="plain" autoFocus onClick={() => setStep("idle")}>
        Keep
      </button>
    </div>
  );
}
