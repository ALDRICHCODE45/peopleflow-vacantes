import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const read = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8")

/** The class string of the first line holding `marker`: the control's own base classes. */
const lineWith = (path: string, marker: string) => {
  const line = read(path).split("\n").find((entry) => entry.includes(marker))
  if (!line) throw new Error(`${path}: «${marker}» not found`)
  return line
}

describe("control shape", () => {
  it.each([
    ["components/ui/button.tsx", "group/button inline-flex"],
    ["components/company-dashboard/ui/button.tsx", "group/button inline-flex"],
    ["components/ui/input.tsx", "h-8 w-full"],
    ["components/ui/textarea.tsx", "min-h-16 w-full"],
    ["components/ui/select.tsx", "flex w-fit items-center justify-between"],
    ["components/ui/toggle.tsx", "group/toggle inline-flex"],
    ["components/ui/input-group.tsx", "group/input-group relative flex"],
    ["components/ui/combobox.tsx", "flex min-h-8 flex-wrap"],
  ])("%s uses the 10 px control radius", (path, marker) => {
    const line = lineWith(path, marker)
    expect(line).toMatch(/(^|[\s"])rounded-lg(\s|")/)
    expect(line).not.toMatch(/(^|[\s"])rounded-(xl|2xl|full)(\s|")/)
  })

  it.each([
    "components/ui/button.tsx",
    "components/company-dashboard/ui/button.tsx",
    "components/ui/badge.tsx",
    "components/ui/accordion.tsx",
  ])("%s transitions only the properties that change", (path) => {
    expect(read(path)).not.toContain("transition-all")
  })
})
