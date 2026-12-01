export function stripAccentsAndLower(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeWhitespaceCollapse(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

export function cleanMultilineCellValue(raw: string): string {
  const lines = raw.split(/\r?\n/).map((line) => line.trim());
  const joined = lines.join('\n').trim();
  if (joined === '' || joined === '-') {
    return '';
  }
  return joined;
}

export function buildSearchText(values: Array<string | number | null | undefined>): string {
  const parts: string[] = [];
  for (const val of values) {
    if (val === null || val === undefined) continue;
    const str = String(val).trim();
    if (str.length > 0) {
      parts.push(stripAccentsAndLower(str));
    }
  }
  return parts.join(' ');
}
