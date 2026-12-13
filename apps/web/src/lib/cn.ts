export type ClassValue = string | false | null | undefined;

/** Une clases sin dependencias externas ni concatenaciones accidentales. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
