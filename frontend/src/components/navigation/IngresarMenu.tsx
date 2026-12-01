"use client";

import Link from "next/link";
import { ChevronDownIcon, UserRoundIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { IdentitySessionProvider, useIdentity } from "@/features/identity/identity-session";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "cn";

export type IngresarMenuProps = {
  /** Trigger-only styling hook so PublicShell and marketing fit their tokens. */
  className?: string;
  /**
   * Below sm the anonymous trigger collapses to an icon by default (the public
   * header needs the room). The marketing bar has room for the label because
   * its theme control and CTA live in the mobile menu, so it opts out.
   */
  compactOnMobile?: boolean;
};

/**
 * Shared dual-login entry point.
 *
 * The trigger is a real Button, and Base UI owns `aria-haspopup`, the expanded
 * state, keyboard/typeahead, Escape and focus return, so this component adds no
 * menu behavior of its own. Both destinations are Next Links rendered through
 * the shared menu item primitive, keeping navigation declarative. The popup
 * stays on semantic `popover`/`accent` tokens with 40px touch targets, and its
 * label plus both items share one `DropdownMenuGroup`, because Base UI group
 * parts throw outside a group.
 */
export function IngresarMenu({ className, compactOnMobile = true }: IngresarMenuProps) {
  return (
    <IdentitySessionProvider>
      <IdentityMenu className={className} compactOnMobile={compactOnMobile} />
    </IdentitySessionProvider>
  );
}

function IdentityMenu({ className, compactOnMobile = true }: IngresarMenuProps) {
  const { status, result } = useIdentity();
  const role = status === "ready" && result?.ok ? result.data.role : null;
  const name = status === "ready" && result?.ok ? result.data.user?.full_name ?? "" : "";
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("");
  const href = role === "candidate" ? "/candidato/dashboard"
    : role === "recruiter" ? "/empresa/dashboard" : null;

  if (href) {
    // Match CandidateAuthControls: explicitly retain link semantics on Base UI's Button.
    return (
      <Button
        nativeButton={false}
        role="link"
        variant="outline"
        render={<Link href={href} />}
        className={cn("min-h-10 gap-2 py-1 pr-4 pl-1 max-sm:min-w-10 max-sm:p-1", className, "rounded-full")}
      >
        {/* Same initials avatar as the dashboard sidebar account row; decorative, the label names the link. */}
        <Avatar aria-hidden="true" className="size-8">
          <AvatarFallback className="bg-primary text-xs font-medium text-primary-foreground">
            {initials || <UserRoundIcon className="size-4" />}
          </AvatarFallback>
        </Avatar>
        <span className="max-sm:sr-only">Mi cuenta</span>
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" variant="ghost" className={cn("min-h-10 gap-1.5 px-3", compactOnMobile && "max-sm:min-w-10 max-sm:px-0", className)} />}
      >
        {/* Below sm the trigger collapses to its 40px icon target so the public
            header keeps brand, theme control, and the unchanged publish CTA
            inside 375px; the label still carries the accessible name. */}
        <span className={compactOnMobile ? "max-sm:sr-only" : undefined}>Ingresar</span>
        <ChevronDownIcon aria-hidden="true" className="size-4 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom" className="min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Ingresar como</DropdownMenuLabel>
          <DropdownMenuItem className="min-h-10" render={<Link href="/candidato/login" />}>
            Candidato
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-10" render={<Link href="/empresa/login" />}>
            Empresa
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
