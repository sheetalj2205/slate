"use client";

import Link from "next/link";

/** Grey lines in the place the real text will take. */
export function BoardOutline() {
  return (
    <div className="outline" aria-hidden="true">
      <i className="line" />
      <i className="line big" />
      <i className="line wide" />
    </div>
  );
}

/** Placeholder rows where the list of creators or deals will be. */
function RowsOutline() {
  return (
    <div className="rows-outline" aria-hidden="true">
      <div className="wrap">
        {[0, 1, 2, 3].map((i) => (
          <div className="row" key={i}><i className="ava" /><i className="line" /><i className="line short" /></div>
        ))}
      </div>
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
              <Link href="/">Back to all deals</Link>
            </div>
          </>
        ) : (
          <>
            <p className="hidden" role="status">Loading {what}...</p>
            <BoardOutline />
          </>
        )}
      </div>
      {!problem && <RowsOutline />}
    </div>
  );
}
