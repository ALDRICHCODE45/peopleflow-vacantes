"use client";

import * as React from "react";
import { dismissActionResult } from "@/components/feedback/notify";
import { notifyDraftSaveResult } from "./draft-save-feedback";
import { saveDraftV2Action, type DraftSaveResult } from "../actions";
import {
  draftV2SnapshotToPatchBody,
  draftV2SnapshotToPostBody,
} from "../screening-v2/wire";
import type { LocalDraftV2Snapshot } from "./draft-screening-v2-state";

import type { DraftLeaveGuardHandle } from "./draft-leave-guard";
import { draftPath } from "../reopen/handover";

export type DraftIdentity = { draftId: string; etag: string };

/** What the next editor needs to go on saving. The refs are the same ones: a save on its way still leaves its answer there. */
export type DraftSaveHandover = { identity: React.RefObject<DraftIdentity | null>; inFlight: React.RefObject<boolean>; revision: React.RefObject<number>; result: DraftSaveResult | null; dirty: boolean; /** Whom a save tells how it goes: the editor that is on the screen. */ tell: React.RefObject<Tell | null> };
type Tell = { pending: (value: boolean) => void; result: (value: DraftSaveResult | null) => void; dirty: (value: boolean) => void };

/** In-memory identity/key only: no autosave, automatic retries or browser credentials. */
export function useDraftSave(initialIdentity?: DraftIdentity, leaveGuard?: React.RefObject<DraftLeaveGuardHandle | null>, taken?: DraftSaveHandover) {
  const pendingUrl = React.useRef<string | null>(null);
  const ownIdentity = React.useRef<DraftIdentity | null>(initialIdentity ?? null), identity = taken?.identity ?? ownIdentity;
  const createKey = React.useRef<string | null>(null);
  const ownInFlight = React.useRef(false), inFlight = taken?.inFlight ?? ownInFlight;
  const ownRevision = React.useRef(0), revision = taken?.revision ?? ownRevision;
  const [pending, setPending] = React.useState(taken?.inFlight.current ?? false);
  const [result, setResult] = React.useState<DraftSaveResult | null>(taken?.result ?? null);
  const [dirty, setDirty] = React.useState(taken?.dirty ?? false);

  const ownTell = React.useRef<Tell | null>(null), tell = taken?.tell ?? ownTell;
  React.useLayoutEffect(() => { tell.current = { pending: setPending, result: setResult, dirty: setDirty }; }, [tell]);

  function edited() {
    revision.current += 1;
    setDirty(true);
  }

  async function save(snapshot: LocalDraftV2Snapshot, template?: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    tell.current?.pending(true);
    tell.current?.result(null);
    const attemptedAt = new Date().toISOString();
    dismissActionResult("draft-save");
    const savingRevision = revision.current;
    try {
      const body = identity.current
        ? draftV2SnapshotToPatchBody(snapshot)
        : draftV2SnapshotToPostBody(snapshot);
      // Keep the key on every failure, including disconnects and changed-body
      // conflicts. Only a confirmed create may release it.
      if (!identity.current && !createKey.current) {
        createKey.current = crypto.randomUUID();
      }
      const response = await saveDraftV2Action(
        identity.current
          ? { ...identity.current, body }
          : { idempotencyKey: createKey.current!, body, ...(template ? { template } : {}) },
      );
      const updated = identity.current !== null;
      if (response.ok) {
        const created = identity.current === null;
        identity.current = { draftId: response.draftId, etag: response.etag };
        if (created) pendingUrl.current = draftPath(response.draftId);
        // Collapse the duplicate editor entry BEFORE replacing /nuevo. Await the
        // guard's own popstate, not a timer guessing when history.go completed.
        const released = await (leaveGuard?.current?.releaseSentinel() ?? Promise.resolve(true));
        if (released && pendingUrl.current) {
          // `null` state on purpose: Next.js 15 syncs its router with native replaceState
          // only when the state is not its own (__NA). Copying history.state made Next
          // ignore the change and restore /nuevo on its next commit. The editor stays mounted.
          window.history.replaceState(null, "", pendingUrl.current);
          pendingUrl.current = null;
        }
        createKey.current = null;
        // Edits during the write or history traversal still need protection, now
        // on the saved URL. dirty may already be true, so rearm explicitly.
        const stillDirty = revision.current !== savingRevision;
        if (stillDirty) leaveGuard?.current?.protect();
        tell.current?.dirty(stillDirty);
      }
      tell.current?.result(response);
      notifyDraftSaveResult(response, updated, attemptedAt);
      return revision.current === savingRevision ? response : undefined;
    } catch {
      // A rejected Server Action may have completed its write before disconnecting.
      const failure = { ok: false, reason: "no_response", reference: {} } as const;
      tell.current?.result(failure);
      notifyDraftSaveResult(failure, identity.current !== null, attemptedAt);
    } finally {
      inFlight.current = false;
      tell.current?.pending(false);
    }
  }

  return { save, edited, pending, result, dirty, saved: identity.current !== null, handover: { identity, inFlight, revision, result, dirty, tell } };
}
