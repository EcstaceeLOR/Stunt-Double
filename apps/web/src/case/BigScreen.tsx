import { useEffect, useState, type CSSProperties } from "react";
import type { Frame } from "./frames.ts";

interface Picture {
  src: string;
  width: number;
  height: number;
}

/** The Double’s phone, hung over the arena. A glove shows what was tapped and types what was typed. */
export function BigScreen({ frame }: { frame: Frame | undefined }) {
  const [shown, setShown] = useState<Picture>();
  const wanted = frame?.picture;

  // The last picture stays up until the next one is ready, so the screen never goes blank.
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const image = new Image();
    image.src = wanted;
    image.decode().then(
      () => {
        if (current)
          setShown({ src: wanted, width: image.naturalWidth, height: image.naturalHeight });
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [wanted]);

  const box = shown && shown.src === wanted ? frame?.target?.box : undefined;
  const spot = box && {
    "--x": (box.x + box.width / 2) / shown.width,
    "--y": (box.y + box.height / 2) / shown.height,
    // The fingertip rests low on a button, so that you can still read what it says.
    "--tip": (box.y + box.height * 0.72) / shown.height,
    "--w": box.width / shown.width,
    "--h": box.height / shown.height,
  };
  const typed = frame?.target?.typed;

  return (
    <div className="hung">
      <div className="phone">
        <div className="screen">
          {shown ? (
            <img
              src={shown.src}
              alt={frame ? `The Double’s screen. ${frame.note}.` : "The Double’s screen"}
            />
          ) : (
            <p>What the Double sees shows up here.</p>
          )}
          {spot && (
            <div className="touch" style={spot as CSSProperties} aria-hidden="true">
              <div className="ring" key={`${frame?.id ?? ""} ring`} />
              {typed && (
                <span
                  className="typed"
                  key={frame?.id}
                  style={{ "--letters": typed.length } as CSSProperties}
                >
                  {typed}
                </span>
              )}
              <svg className="glove" viewBox="0 0 64 78">
                <rect x="21" y="59" width="29" height="15" rx="4" />
                <path d="M20 41V11a6 6 0 0 1 12 0v18a5.4 5.4 0 0 1 10.4-1 5.4 5.4 0 0 1 10.6 3v15c0 10-6 16-16 16h-6c-8 0-13-5-17-12l-6-10a5.2 5.2 0 0 1 8-6Z" />
              </svg>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
