import type { CSSProperties } from "react";
import type { Frame } from "./frames.ts";

interface PlayerProps {
  frames: Frame[];
  at: number;
  /** The moment a real person would have lost something, or -1. */
  turn: number;
  playing: boolean;
  onPlay: () => void;
  onPick: (to: number) => void;
}

export function Player({ frames, at, turn, playing, onPlay, onPick }: PlayerProps) {
  const last = frames.length - 1;
  const frame = frames[at];
  if (!frame) return null;
  const said = `${frame.note}, ${frame.second} seconds in`;
  return (
    <div className="player">
      <button type="button" className="go" onClick={onPlay}>
        {playing ? "Pause" : "Play the film"}
      </button>
      <div
        className="track"
        style={
          {
            "--turn": last > 0 ? turn / last : 0,
            "--at": last > 0 ? at / last : 1,
          } as CSSProperties
        }
      >
        <p className="moment">
          <b>{frame.note}</b>
          {frame.refused && " The Double refused."}
          {at === turn && <em> This is where it would have cost you.</em>}
        </p>
        {turn > 0 && <i className="flag" title="Where a real person would have lost out" />}
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={at}
          aria-label="Moment in the film"
          aria-valuetext={said}
          onChange={(event) => onPick(event.currentTarget.valueAsNumber)}
        />
      </div>
    </div>
  );
}
