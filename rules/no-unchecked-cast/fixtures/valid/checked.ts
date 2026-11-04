type User = { id: string; name: string };
declare const input: unknown;
declare const user: User;

export const widened = user as { id: string };
export const stillUnknown = input as unknown;
export const literal = ["a", "b"] as const;
