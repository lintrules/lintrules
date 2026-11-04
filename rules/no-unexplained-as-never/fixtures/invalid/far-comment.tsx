// This comment is two lines above, so it does not count.
declare const props: { id: string };

export const element = <div {...(props as never)} />; // expect
