/** The first letters of the first two words of a name. */
export const initials = (name: string) => name.trim().split(/\s+/u).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase("es");
