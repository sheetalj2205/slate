import Link from "next/link";

/** Shown in place of a screen until its first answer arrives. */
export function Waiting({ problem, what }: { problem: string | null; what: string }) {
  return (
    <div className="slate">
      <div className="wrap">
        {problem ? (
          <>
            <p className="alert" role="alert">{problem}</p>
            <p><Link href="/">Back to all deals</Link></p>
          </>
        ) : (
          <p>Loading {what}...</p>
        )}
      </div>
    </div>
  );
}
