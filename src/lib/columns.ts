export interface ColumnSpec {
  include: string[];
  exclude?: string[];
  bonus?: string[];
}

export interface ColumnMatch {
  index: number;
  header: string;
  tokens: string[];
  score: number;
}

export function headerTokens(value: unknown): string[] {
  return String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function normalizeLabel(value: unknown): string {
  return headerTokens(value).join('_');
}

function phraseTokens(phrase: string): string[] {
  return headerTokens(phrase);
}

export function scoreColumn(header: unknown, spec: ColumnSpec): number {
  const tokens = headerTokens(header);
  if (tokens.length === 0) return -Infinity;
  const normalized = tokens.join('_');

  const excluded = (spec.exclude ?? []).some((phrase) => {
    const excludedTokens = phraseTokens(phrase);
    return excludedTokens.some((token) => tokens.includes(token));
  });
  if (excluded) return -Infinity;

  let score = 0;
  for (const phrase of spec.include) {
    const tokensForPhrase = phraseTokens(phrase);
    if (tokensForPhrase.length === 0) continue;
    if (normalized === tokensForPhrase.join('_')) {
      score = Math.max(score, 100 + tokensForPhrase.length);
      continue;
    }
    if (tokensForPhrase.every((token) => tokens.includes(token))) {
      score = Math.max(score, 50 + tokensForPhrase.length * 2);
      continue;
    }
    const hits = tokensForPhrase.filter((token) => tokens.includes(token)).length;
    if (hits > 0) score = Math.max(score, hits * 8);
  }

  if (score > 0 && (spec.bonus ?? []).some((phrase) => phraseTokens(phrase).some((token) => tokens.includes(token)))) {
    score += 5;
  }
  return score;
}

export function rankColumns(headers: string[], spec: ColumnSpec): ColumnMatch[] {
  return headers
    .map((header, index) => {
      const score = scoreColumn(header, spec);
      return { index, header, tokens: headerTokens(header), score };
    })
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

export function findBestColumn(headers: string[], spec: ColumnSpec): ColumnMatch | null {
  return rankColumns(headers, spec)[0] ?? null;
}
