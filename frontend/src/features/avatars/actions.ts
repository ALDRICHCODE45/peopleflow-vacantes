"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import { deleteAvatar, getFaces, putAvatar } from "./client";
import type { Choice, Faces, Mine } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadFacesAction(): Promise<Result<Faces>> { return signedIn(getFaces); }
export async function chooseAvatarAction(choice: Choice): Promise<Result<Mine>> { return signedIn(token => putAvatar(token, choice)); }
export async function backToInitialsAction(): Promise<Result<null>> { return signedIn(deleteAvatar); }
