export function normalizeGameName(input: string): string {
  return input
    .replace(/^['"]|['"]$/g, "")
    .replace(/\\/g, "/")
    .split("/")
    .pop()!
    .replace(/\.(exe|bat|cmd|sh|appimage|xci|nsp|iso|rom)$/i, "")
    .replace(/[._-]+/g, " ")
    .replace(/\b(v?\d+(?:\.\d+)+|update|portable|win64|x64|x86|launcher)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
