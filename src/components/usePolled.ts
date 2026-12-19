import { useEffect, useState } from "react";
import { api, messageOf } from "./api";

export const REFRESH_MS = 8000;

/** Loads one route and keeps it fresh while the page is visible. `data` is undefined until the first answer. */
export function usePolled<T>(path: string): { data: T | undefined; problem: string | null } {
  const [data, setData] = useState<T>();
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      api<T>(path).then(
        (d) => { if (live) { setData(d); setProblem(null); } },
        (e) => { if (live) setProblem(messageOf(e)); },
      );
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => { live = false; clearInterval(timer); };
  }, [path]);
  return { data, problem };
}
