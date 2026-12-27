import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** A telephone or an email, one touch away. */
export const Reach = ({ href, label, children }: { href: string; label: string; children: ReactNode }) => <Button variant="outline" className="h-10 max-w-full" nativeButton={false} render={<a href={href} aria-label={label} role="link" />}>{children}</Button>;
