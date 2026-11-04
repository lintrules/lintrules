declare const handler: (event: string) => void;
// The event map is generated after this file is compiled.
const value = handler as never;
const other = handler as never; /* same-line reason also counts */
const plain = handler as unknown;
export { value, other, plain };
