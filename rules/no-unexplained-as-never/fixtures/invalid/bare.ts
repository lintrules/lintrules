declare const handler: (event: string) => void;
const value = handler as never; // expect
const other = <never>handler; // expect
export { value, other };
