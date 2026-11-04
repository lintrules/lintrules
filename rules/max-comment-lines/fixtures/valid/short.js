// Rounds half away from zero, unlike Math.round, to match the billing provider.
export const round = (x) => Math.sign(x) * Math.round(Math.abs(x));

const a = 1; // one
const b = 2; // two
const c = 3; // three
const d = 4; // four
export { a, b, c, d };
