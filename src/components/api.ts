export class ApiProblem extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Calls our API. Failures become an ApiProblem with wording we can show. */
export async function api<T>(path: string, method: "GET" | "POST" | "PATCH" = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiProblem("Slate could not be reached. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiProblem(data?.error?.message ?? "Something went wrong. Please try again.", res.status);
  return data as T;
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");
