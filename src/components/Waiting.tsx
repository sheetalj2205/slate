"use client";

import Link from "next/link";

/** The grey outline of a board, in the place the real one will take. */
export function BoardOutline() {
  return (
    <div className="outline" aria-hidden="true">
      <i className="line" />
      <i className="line big" />
      <div className="spots"><i /><i /><i /></div>
    </div>
  );
}

/** Shown in place of a screen until its first answer arrives. */
export function Waiting({ problem, what }: { problem: string | null; what: string }) {
  return (
    <div className="slate">
      <div className="wrap">
        {problem ? (
          <>
            <h1>We couldn&rsquo;t load {what}</h1>
            <p className="alert" role="alert">{problem}</p>
            <div className="acts retry">
              <button onClick={() => window.location.reload()}>Try again</button>
              <Link className="label" href="/">Back to all deals</Link>
            </div>
          </>
        ) : (
          <>
            <p className="hidden" role="status">Loading {what}...</p>
            <BoardOutline />
          </>
        )}
      </div>
    </div>
  );
}
