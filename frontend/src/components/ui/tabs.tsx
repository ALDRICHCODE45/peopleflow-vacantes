"use client"

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

import { crossfade } from "@/components/motion/crossfade"
import { Mark } from "@/components/motion/mark"

function Tabs({
  className,
  orientation = "horizontal",
  onValueChange,
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      // Local fix (user-approved exception, §19): the registry only set data-orientation;
      // Base UI needs `orientation` for vertical aria-orientation and arrow-key navigation.
      orientation={orientation}
      // One view turns into the next without a cut; with the keyboard it is simply there.
      onValueChange={onValueChange && ((value, details) => crossfade(() => onValueChange(value, details), details.event, (details.event.target as Element | null)?.closest?.<HTMLElement>("[data-slot=tabs-list]")))}
      data-orientation={orientation}
      className={cn(
        "group/tabs flex gap-2 data-horizontal:flex-col",
        className
      )}
      {...props}
    />
  )
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center justify-center rounded-xl p-1 text-muted-foreground group-data-horizontal/tabs:h-9 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        // Segmented track. Counts inside a trigger share one look: neutral at
        // rest, primary tint on the active tab (close to accentTabCount, token-only).
        default:
          "bg-muted [&_[data-slot=badge]]:h-5 [&_[data-slot=badge]]:min-w-5 [&_[data-slot=badge]]:rounded-full [&_[data-slot=badge]]:border-0 [&_[data-slot=badge]]:bg-foreground/[0.06] [&_[data-slot=badge]]:px-1.5 [&_[data-slot=badge]]:text-foreground/75 [&_[data-slot=badge]]:tabular-nums [&_[data-active]_[data-slot=badge]]:bg-primary/10 [&_[data-active]_[data-slot=badge]]:text-primary dark:[&_[data-slot=badge]]:bg-foreground/10 dark:[&_[data-active]_[data-slot=badge]]:bg-primary/30 dark:[&_[data-active]_[data-slot=badge]]:text-foreground",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function TabsList({
  className,
  variant = "default",
  mark = true,
  children,
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants> & {
  /** The mark that travels to the chosen tab. Without it when the tabs draw the chosen one in a way of their own. */
  mark?: boolean
}) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), "relative", className)}
      {...props}
    >
      {mark && (variant === "line" ? <Mark line /> : <Mark className="rounded-lg bg-background shadow-sm dark:bg-foreground/10 dark:shadow-none" />)}
      {children}
    </TabsPrimitive.List>
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-lg border border-transparent! px-3 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/70 transition-[color,background-color,box-shadow] duration-150 group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start group-data-vertical/tabs:px-3 group-data-vertical/tabs:py-0.5 hover:text-foreground focus-visible:pf-focus-outline disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "group-data-[variant=line]/tabs-list:px-1.5 group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent group-data-[variant=line]/tabs-list:data-active:shadow-none dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:shadow-none",
        // Active segment lifts out of the muted track; mirrors the segmented Toggle variant.
        "data-active:bg-background data-active:text-foreground data-active:shadow-sm dark:data-active:bg-foreground/10 dark:data-active:text-foreground dark:data-active:shadow-none",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants }
