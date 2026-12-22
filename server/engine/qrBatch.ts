import { randomUUID } from 'node:crypto';
import type { QrBatchDuplicate, QrItem } from '../../shared/types.js';

const TEPEXIA_SHORT_URL_REGEX = /(?:^|\/\/)(?:www\.)?tepexia\.com\/r\/([a-zA-Z0-9_-]{3,20})(?:[/?#]|$)/i;

/**
 * Extracts a short Tepexia QR ID from a redirect URL (e.g. tepexia.com/r/AB12CD).
 */
export function extractTepexiaId(value: string): string | undefined {
  const match = value.trim().match(TEPEXIA_SHORT_URL_REGEX);
  return match ? match[1].toUpperCase() : undefined;
}

function normalizeUrlForKey(raw: string): string {
  const trimmed = raw.trim();
  const tepexiaId = extractTepexiaId(trimmed);
  if (tepexiaId) {
    return `tepexia:${tepexiaId}`;
  }
  try {
    const parsed = new URL(trimmed);
    const pathname = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol.toLowerCase()}//${parsed.hostname.toLowerCase()}${pathname}${parsed.search}`;
  } catch {
    return trimmed.toLowerCase();
  }
}

export function normalizeQrKey(item: QrItem): string {
  if (item.decodedText && item.decodedText.trim().length > 0) {
    return normalizeUrlForKey(item.decodedText);
  }
  if (item.sourceType === 'url') {
    return normalizeUrlForKey(item.sourceValue);
  }
  // Fallback for image items without decodedText: compare exact data URL
  return item.sourceValue.trim();
}

export function detectDuplicates(items: QrItem[]): {
  duplicates: QrBatchDuplicate[];
  duplicateCount: number;
} {
  const map = new Map<string, { indices: number[]; itemIds: string[] }>();

  items.forEach((item, index) => {
    const key = normalizeQrKey(item);
    const entry = map.get(key) ?? { indices: [], itemIds: [] };
    entry.indices.push(index);
    entry.itemIds.push(item.id);
    map.set(key, entry);
  });

  const duplicates: QrBatchDuplicate[] = [];
  let duplicateCount = 0;

  for (const [key, entry] of map.entries()) {
    if (entry.indices.length > 1) {
      duplicates.push({ key, indices: entry.indices, itemIds: entry.itemIds });
      duplicateCount += entry.indices.length - 1;
    }
  }

  return { duplicates, duplicateCount };
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses newline-separated URLs or simple CSV lines (`url` or `label,url`).
 * Skips blank lines and an obvious CSV header row.
 */
export function parseRawQrText(rawText: string): QrItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const items: QrItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]).filter((c) => c.length > 0);
    if (cols.length === 0) continue;

    // Skip obvious CSV header row on line 0
    if (i === 0 && cols.every((c) => !isHttpUrl(c))) {
      const headerLike = cols.some((c) => /^(url|link|qr|id|label|code)$/i.test(c));
      if (headerLike) continue;
    }

    let label: string | undefined;
    let url = '';

    if (cols.length === 1) {
      url = cols[0];
    } else {
      // Support either `label,url` or `url,label`
      const urlIdx = cols.findIndex((c) => isHttpUrl(c));
      if (urlIdx === -1) {
        url = cols[1];
        label = cols[0];
      } else {
        url = cols[urlIdx];
        label = cols[urlIdx === 0 ? 1 : 0];
      }
    }

    if (!isHttpUrl(url)) {
      throw new Error(`Invalid URL on line ${i + 1}: "${url}"`);
    }

    items.push({
      id: randomUUID(),
      label: label || extractTepexiaId(url),
      sourceType: 'url',
      sourceValue: url,
      decodedText: url,
    });
  }

  return items;
}
