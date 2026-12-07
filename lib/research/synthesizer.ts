import { Citation } from './citations';
import { getDomainAuthorityScore } from './verification';

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  score?: number;
  metadata?: Record<string, unknown>;
}

export interface SynthesisResult {
  answer: string;
  citations: Citation[];
  conflicts: Conflict[];
}

export interface Conflict {
  claim: string;
  sources: { citation: Citation; stance: 'supports' | 'contradicts' | 'neutral'; domainAuthority: number }[];
  severity: 'low' | 'medium' | 'high';
}

function extractClaims(text: string): string[] {
  const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(s => s.length > 20);
  return sentences;
}

function normalizeClaim(claim: string): string {
  return claim.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function claimsAreSimilar(claim1: string, claim2: string, threshold = 0.7): boolean {
  const words1 = new Set(claim1.split(' '));
  const words2 = new Set(claim2.split(' '));
  const intersection = new Set([...words1].filter(x => words2.has(x)));
  const union = new Set([...words1, ...words2]);
  return intersection.size / union.size >= threshold;
}

function detectStance(sourceText: string, claim: string): 'supports' | 'contradicts' | 'neutral' {
  const claimNorm = normalizeClaim(claim);
  const sourceNorm = normalizeClaim(sourceText);
  
  const claimWords = new Set(claimNorm.split(' ').filter(w => w.length > 2));
  const sourceWords = new Set(sourceNorm.split(' ').filter(w => w.length > 2));
  
  const overlap = [...claimWords].filter(w => sourceWords.has(w)).length;
  const claimWordCount = claimWords.size;
  
  if (claimWordCount === 0) return 'neutral';
  
  const ratio = overlap / claimWordCount;
  
  const negationWords = ['not', 'no', 'never', 'none', 'neither', 'nor', 'without', 'lack', 'absent'];
  const hasNegationInSource = negationWords.some(n => sourceNorm.includes(` ${n} `) || sourceNorm.startsWith(`${n} `));
  const hasNegationInClaim = negationWords.some(n => claimNorm.includes(` ${n} `) || claimNorm.startsWith(`${n} `));
  
  const antonymPairs: [string, string][] = [
    ['flat', 'round'], ['flat', 'spherical'], ['flat', 'curved'],
    ['hot', 'cold'], ['big', 'small'], ['large', 'small'],
    ['fast', 'slow'], ['quick', 'slow'], ['increase', 'decrease'],
    ['rise', 'fall'], ['up', 'down'], ['positive', 'negative'],
    ['true', 'false'], ['correct', 'incorrect'], ['right', 'wrong'],
    ['yes', 'no'], ['support', 'oppose'], ['agree', 'disagree'],
    ['accept', 'reject'], ['prove', 'disprove'], ['confirm', 'refute'],
  ];
  
  let hasAntonymConflict = false;
  for (const [word1, word2] of antonymPairs) {
    const claimHas1 = claimNorm.includes(word1);
    const claimHas2 = claimNorm.includes(word2);
    const sourceHas1 = sourceNorm.includes(word1);
    const sourceHas2 = sourceNorm.includes(word2);
    
    if ((claimHas1 && sourceHas2) || (claimHas2 && sourceHas1)) {
      hasAntonymConflict = true;
      break;
    }
  }
  
  if (hasAntonymConflict) return 'contradicts';
  if (hasNegationInSource !== hasNegationInClaim && ratio > 0.3) return 'contradicts';
  
  if (ratio > 0.4) return 'supports';
  if (ratio < 0.15) return 'contradicts';
  return 'neutral';
}

export function detectConflicts(citations: Citation[], answer: string): Conflict[] {
  const claims = extractClaims(answer);
  const conflicts: Conflict[] = [];

  for (const claim of claims) {
    const normalizedClaim = normalizeClaim(claim);
    const stances = citations.map(citation => ({
      citation,
      stance: detectStance(citation.snippet, claim) as 'supports' | 'contradicts' | 'neutral',
      domainAuthority: getDomainAuthorityScore(citation.url),
    }));

    const supports = stances.filter(s => s.stance === 'supports');
    const contradicts = stances.filter(s => s.stance === 'contradicts');

    if (supports.length > 0 && contradicts.length > 0) {
      const severity: 'low' | 'medium' | 'high' = 
        contradicts.length >= supports.length ? 'high' :
        contradicts.length >= Math.ceil(supports.length / 2) ? 'medium' : 'low';

      conflicts.push({
        claim,
        sources: [...supports, ...contradicts],
        severity,
      });
    }
  }

  return conflicts;
}

function insertInlineCitations(answer: string, citations: Citation[]): string {
  let result = answer;
  const sentences = answer.split(/([.!?]+)/);
  
  if (citations.length === 0) return answer;

  const citationPerSentence = Math.max(1, Math.floor(citations.length / Math.max(1, sentences.filter(s => s.trim().length > 10).length)));
  let citationIndex = 0;

  return sentences.map((sentence, i) => {
    if (!sentence.trim() || /^[.!?]+$/.test(sentence)) return sentence;
    
    const trimmed = sentence.trim();
    if (trimmed.length < 15) return sentence;
    
    const citationsForThisSentence = citations.slice(citationIndex, citationIndex + citationPerSentence);
    citationIndex += citationPerSentence;
    
    if (citationsForThisSentence.length === 0) return sentence;
    
    const markers = citationsForThisSentence.map((_, idx) => `[${citations.indexOf(citationsForThisSentence[idx]) + 1}]`).join('');
    return `${trimmed}${markers}`;
  }).join('');
}

export async function synthesizeAnswer(
  query: string,
  sources: SearchResult[],
  citations: Citation[]
): Promise<SynthesisResult> {
  if (sources.length === 0 && citations.length === 0) {
    return {
      answer: 'No sources available to synthesize an answer.',
      citations: [],
      conflicts: [],
    };
  }

  const allCitations = [...citations];
  
  for (const source of sources) {
    const exists = allCitations.some(c => c.url === source.url);
    if (!exists) {
      allCitations.push({
        id: crypto.randomUUID(),
        url: source.url,
        title: source.title,
        source: source.source,
        snippet: source.snippet,
        confidence: 0.7,
        accessedAt: Date.now(),
        contentHash: source.url,
        metadata: source.metadata as Citation['metadata'] || {},
      });
    }
  }

  const uniqueCitations = allCitations.filter((c, i, arr) => 
    arr.findIndex(x => x.contentHash === c.contentHash) === i
  );

  const snippets = uniqueCitations.map(c => c.snippet).join(' ');
  
  const keyPoints = uniqueCitations
    .slice(0, 5)
    .map((c, i) => `${i + 1}. ${c.snippet}`)
    .join('\n');

  let answer = `Based on ${uniqueCitations.length} source${uniqueCitations.length !== 1 ? 's' : ''}:\n\n`;
  answer += keyPoints;
  answer += `\n\nThese sources address the query: "${query}".`;

  const answerWithCitations = insertInlineCitations(answer, uniqueCitations);
  const conflicts = detectConflicts(uniqueCitations, answer);

  return {
    answer: answerWithCitations,
    citations: uniqueCitations,
    conflicts,
  };
}

export function formatSynthesisResult(result: SynthesisResult, citationStyle: 'apa' | 'mla' | 'ieee' | 'inline' = 'inline'): string {
  let output = result.answer + '\n\n';
  
  if (result.citations.length > 0) {
    output += '## References\n\n';
    output += formatCitationsForStyle(result.citations, citationStyle);
  }

  if (result.conflicts.length > 0) {
    output += '\n\n## ⚠️ Detected Conflicts\n\n';
    for (const conflict of result.conflicts) {
      output += `**Claim:** ${conflict.claim}\n`;
      output += `**Severity:** ${conflict.severity.toUpperCase()}\n`;
      output += `**Sources:**\n`;
      for (const source of conflict.sources) {
        const authorityLabel = source.domainAuthority >= 0.8 ? '🔬 High' : source.domainAuthority >= 0.6 ? '📰 Medium' : '📝 Standard';
        output += `- ${source.stance.toUpperCase()}: ${source.citation.title} (${source.citation.url}) — ${authorityLabel} authority (${(source.domainAuthority * 100).toFixed(0)}%)\n`;
      }
      output += '\n';
    }
  }

  const highAuthoritySources = result.citations.filter(c => getDomainAuthorityScore(c.url) >= 0.8).length;
  const mediumAuthoritySources = result.citations.filter(c => getDomainAuthorityScore(c.url) >= 0.6 && getDomainAuthorityScore(c.url) < 0.8).length;
  
  output += '\n\n## 📊 Source Quality Summary\n';
  output += `- **High Authority** (.gov, .edu, academic, established news): ${highAuthoritySources}\n`;
  output += `- **Medium Authority** (.org, reputable sites): ${mediumAuthoritySources}\n`;
  output += `- **Total Sources:** ${result.citations.length}\n`;
  output += `- **Conflicts Detected:** ${result.conflicts.length}\n`;

  return output;
}

function formatCitationsForStyle(citations: Citation[], style: 'apa' | 'mla' | 'ieee' | 'inline'): string {
  switch (style) {
    case 'apa':
      return citations.map((c, i) => {
        const author = c.metadata.author ? `${c.metadata.author}, ` : '';
        const date = c.metadata.publishedAt ? new Date(c.metadata.publishedAt as string).getFullYear() : 'n.d.';
        return `${i + 1}. ${author}(${date}). ${c.title}. Retrieved from ${c.url}`;
      }).join('\n\n');
    case 'mla':
      return citations.map((c, i) => {
        const author = c.metadata.author ? `${c.metadata.author}. ` : '';
        return `${i + 1}. ${author}"${c.title}." ${new URL(c.url).hostname}, ${c.metadata.publishedAt ? new Date(c.metadata.publishedAt as string).toLocaleDateString() : 'n.d.'}, ${c.url}.`;
      }).join('\n\n');
    case 'ieee':
      return citations.map((c, i) => {
        return `[${i + 1}] ${c.title}. ${new URL(c.url).hostname}. [Online]. Available: ${c.url}`;
      }).join('\n\n');
    case 'inline':
    default:
      return citations.map((c, i) => `[${i + 1}] ${c.title} - ${c.url}`).join('\n');
  }
}