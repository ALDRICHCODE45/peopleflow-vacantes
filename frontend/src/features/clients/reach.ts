import type { Failure, Result } from "./model";

/**
 * A server action rejects when this device has no connection, and then nobody knows whether a write arrived. Every call
 * from a screen goes through here, so that a button is never left busy and silent.
 */
export const reach = <T>(call: Promise<Result<T>>): Promise<Result<T>> => call.catch((): Failure => ({ ok: false, code: "uncertain", reference: {} }));
