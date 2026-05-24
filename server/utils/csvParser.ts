/**
 * Resilient RFC 4180-compliant CSV parser and stringifier.
 * Handles quoted fields, escaped quotes, and newlines within fields.
 */

export function parseCSV(csvText: string): string[][] {
  const result: string[][] = [];
  let row: string[] = [''];
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        // Escaped double quote
        row[row.length - 1] += '"';
        i++;
      } else {
        // Toggle quote state
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push('');
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      result.push(row);
      row = [''];
    } else {
      row[row.length - 1] += char;
    }
  }

  if (row.length > 1 || row[0] !== '') {
    result.push(row);
  }

  return result.map(r => r.map(cell => cell.trim()));
}

export function stringifyCSV(rows: string[][]): string {
  return rows.map(row => 
    row.map(cell => {
      const clean = String(cell || '').replace(/"/g, '""');
      if (clean.includes(',') || clean.includes('\n') || clean.includes('\r') || clean.includes('"')) {
        return `"${clean}"`;
      }
      return clean;
    }).join(',')
  ).join('\r\n');
}
