export const err = <E>(error: E) => ({ ok: false as const, error });
