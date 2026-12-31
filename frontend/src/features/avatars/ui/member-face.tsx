"use client";
import { useState, type ReactNode } from "react";
import { cn } from "cn";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { accentAvatar } from "@/lib/accent";
import { useMemberLook } from "../faces";
import { colorOf, pictureOf, type Look } from "../model";

const initialsOf = (name: string) => name.trim().split(/\s+/u).slice(0, 2).map(part => Array.from(part)[0]?.toLocaleUpperCase("es-MX") ?? "").join("");

/** A picture over its colour. `onError`: it could not be read. */
export function FacePicture({ src, color, className, lazy, onError }: { src: string | null; color: string; className?: string; lazy?: boolean; onError?: () => void }) {
  return <span className={cn("block size-full overflow-clip rounded-full", className)} style={{ backgroundColor: color }}>
    {/* eslint-disable-next-line @next/next/no-img-element -- a small file already in its size; blob: while it is being made */}
    {src && <img src={src} alt="" draggable={false} decoding="async" loading={lazy ? "lazy" : undefined} onError={onError} className="size-full object-cover" />}
  </span>;
}

/**
 * Somebody of the team: the face they chose, or their initials. Never for a candidate nor for a contact of a client.
 * It is decorative: the name is written beside it.
 */
export function MemberFace({ id, name, size, className, fallbackClassName = accentAvatar, children }: { id?: string | null; name: string; size?: "default" | "sm" | "lg"; className?: string; fallbackClassName?: string; children?: ReactNode }) {
  const known = useMemberLook({ id, name });
  return <Avatar aria-hidden="true" size={size} className={cn("isolate", className)}>{known ? <Known key={pictureOf(known.look, known.userId)} {...known} name={name} fallbackClassName={fallbackClassName} /> : <AvatarFallback className={fallbackClassName}>{initialsOf(name)}</AvatarFallback>}{children}</Avatar>;
}

/** What happened, over the corner of the face of who did it. */
export const FaceSign = ({ className, children }: { className?: string; children: ReactNode }) => <span className={cn("absolute -right-1.5 -bottom-1 z-10 grid size-5 place-items-center rounded-full bg-card text-primary-text shadow-xs ring-1 ring-border [&_svg]:size-3", className)}>{children}</span>;

function Known({ look, userId, name, fallbackClassName }: { look: Look; userId: string; name: string; fallbackClassName: string }) {
  const [broken, setBroken] = useState(false), src = pictureOf(look, userId);
  if (!src || broken) return <AvatarFallback className={fallbackClassName}>{initialsOf(name)}</AvatarFallback>;
  return <FacePicture src={src} color={colorOf(look.background)} onError={() => setBroken(true)} />;
}
