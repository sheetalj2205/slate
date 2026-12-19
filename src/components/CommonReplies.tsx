/**
 * What creators may answer, shown before the invites go out. Every quote is word for word from data/practice*.jsonl.
 * Those replies are made up, so there are no rates or averages here: they would say nothing about real creators.
 */
export const COMMON_REPLIES = [
  { kind: "Ask for more money", quote: "I can do this, but my total fee is $2900.", about: "The offer was $2,500." },
  { kind: "Ask if the product is sent", quote: "Will you be sending the product to me?" },
  { kind: "Ask about paid ads", quote: "Hi, are paid ads included in this campaign?" },
  { kind: "Say no", quote: "This isn't a good match for me, so I'll pass." },
];

export function CommonReplies() {
  return (
    <section className="common-replies" aria-labelledby="common-replies">
      <div className="heading">
        <h2 id="common-replies">What creators often reply</h2>
        <span className="soft">From our practice replies</span>
      </div>
      <ul>
        {COMMON_REPLIES.map((r) => (
          <li key={r.kind}>
            <b>{r.kind}</b>
            <q>{r.quote}</q>
            {r.about && <span className="soft num">{r.about}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
