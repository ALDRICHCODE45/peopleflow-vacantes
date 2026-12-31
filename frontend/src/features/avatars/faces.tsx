"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useIdentity } from "@/features/identity/identity-session";
import { useCompanyMembershipState } from "@/features/employer-company/company-membership-context";
import { loadFacesAction } from "./actions";
import type { Faces, Look, Mine } from "./model";
import type { Draft } from "./ui/avatar-dialog";
import { together } from "@/lib/reads/together";

const AvatarDialog = dynamic(() => import("./ui/avatar-dialog").then(module => module.AvatarDialog), { ssr: false });

type Value = { userId: string; faces: Faces | null; choose: () => void };
const FacesContext = createContext<Value | null>(null);

/**
 * The faces of the company, read once for every page of the area, and the window to choose one's own. Without them (they
 * are loading, or the read failed) everybody keeps their initials: a face never holds anything else back.
 */
export function MemberFacesProvider({ children }: { children: ReactNode }) {
  const { result } = useIdentity(), membership = useCompanyMembershipState();
  const user = result?.ok ? result.data.user : null, userId = user?.id ?? null, member = membership?.state?.kind === "exists";
  const [read, setRead] = useState<{ userId: string; faces: Faces } | null>(null), [open, setOpen] = useState(false), [opened, setOpened] = useState(false);
  // What was being made when the window closed by accident comes back with it.
  const draft = useRef<Draft | null>(null), latest = useRef(userId);
  useEffect(() => { latest.current = userId; draft.current = null; setOpen(false); }, [userId]);
  const load = useCallback(async () => {
    if (!userId) return;
    const answer = await together(loadFacesAction).catch(() => null);
    if (answer?.ok && latest.current === userId) setRead({ userId, faces: answer.data });
  }, [userId]);
  useEffect(() => { if (member) void load(); }, [member, load]);
  const faces = read?.userId === userId ? read?.faces ?? null : null;
  const saved = useCallback((mine: Mine | null) => {
    if (!userId) return;
    setRead(current => ({ userId, faces: { mine, people: (current?.faces.people ?? []).filter(person => person.user_id !== userId) } }));
    void load();
  }, [userId, load]);
  const choose = useCallback(() => { setOpened(true); setOpen(true); }, []);
  const value = useMemo(() => userId && member ? { userId, faces, choose } : null, [userId, member, faces, choose]);
  return <FacesContext.Provider value={value}>
    {children}
    {value && user && opened && <AvatarDialog open={open} onOpenChange={setOpen} user={{ id: value.userId, name: user.full_name }} mine={faces?.mine ?? null} people={faces?.people ?? []} draft={draft} onSaved={saved} />}
  </FacesContext.Provider>;
}

/** Opens the window to choose one's own; null where nobody has a face (outside the area of a company). */
export const useChooseAvatar = () => useContext(FacesContext)?.choose ?? null;

/**
 * The face somebody of the team chose. By their id; or only by their name where the page knows nothing else, and then
 * two people with the same name keep their initials. An empty id is somebody who is known not to be of the team.
 */
export function useMemberLook({ id, name }: { id?: string | null; name: string }): { look: Look; userId: string } | null {
  const value = useContext(FacesContext);
  if (!value?.faces) return null;
  const { mine, people } = value.faces;
  if (id != null) {
    const look = id === value.userId ? mine : people.find(person => person.user_id === id) ?? null;
    return look && { look, userId: id };
  }
  const known = people.find(person => person.name !== null && person.name === name);
  return known ? { look: known, userId: known.user_id } : null;
}
