"use client";

import * as React from "react";

const subscribe = () => () => {};

/**
 * False in the server HTML and until React takes over the page. A form with a password keeps its submit button natively
 * disabled until then: otherwise Enter makes the browser submit it by itself, with the password in the address.
 */
export function useHydrated(): boolean {
  return React.useSyncExternalStore(subscribe, () => true, () => false);
}
