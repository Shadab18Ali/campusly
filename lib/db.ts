// True when a Supabase error means the table or column has not been created yet (migration not run).
export const isMissing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "42P01" || e.code === "42703" || e.code === "PGRST205" || e.code === "PGRST204" ||
    /does not exist|schema cache|could not find/i.test(e.message || ""));

// Escape LIKE wildcards so user text is matched literally.
export const likeTerm = (q: string) => "%" + q.trim().replace(/[\\%_]/g, (c) => "\\" + c) + "%";

export const rupees = (n: number | null | undefined) => (n == null ? "Ask" : n === 0 ? "Free" : "₹" + n.toLocaleString("en-IN"));
