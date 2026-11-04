type User = { id: string; name: string };
declare const input: unknown;
const raw: any = JSON.parse("{}");

export const fromInput = input as User; // expect
export const fromJson = <User>raw; // expect
