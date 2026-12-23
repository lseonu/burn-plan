export function toCsv(rows: Record<string, string | number | null>[], columns: string[]): string {
  const format = (value: string | number | null) => {
    const field = value === null ? '' : String(value);
    return /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
  };

  return [
    columns.map(format).join(','),
    ...rows.map((row) => columns.map((column) => format(row[column] ?? null)).join(',')),
  ].join('\r\n');
}