import { SearchResult } from './providers';
import { Citation } from './citations';

export interface VerificationClaim {
  claim: string;
  supportingSources: VerificationSource[];
  contradictingSources: VerificationSource[];
  consensusScore: number;
  confidence: number;
}

export interface VerificationSource {
  citation: Citation;
  domainAuthority: number;
  relevanceScore: number;
  stance: 'supports' | 'contradicts' | 'neutral';
}

export interface ConsensusResult {
  consensus: string[];
  conflicts: string[];
}

const HIGH_AUTHORITY_DOMAINS = [
  '.gov',
  '.edu',
  'nih.gov',
  'cdc.gov',
  'who.int',
  'nature.com',
  'science.org',
  'sciencemag.org',
  'nejm.org',
  'thelancet.com',
  'bmj.com',
  'jamanetwork.com',
  'arxiv.org',
  'pubmed.ncbi.nlm.nih.gov',
  'scholar.google.com',
  'researchgate.net',
  'academia.edu',
];

const ESTABLISHED_NEWS = [
  'reuters.com',
  'apnews.com',
  'bbc.com',
  'nytimes.com',
  'washingtonpost.com',
  'theguardian.com',
  'wsj.com',
  'economist.com',
  'ft.com',
  'bloomberg.com',
  'npr.org',
  'pbs.org',
];

function getDomainAuthority(url: string): number {
  try {
    const hostname = new URL(url).hostname.replace('www.', '');
    
    if (HIGH_AUTHORITY_DOMAINS.some(d => hostname.endsWith(d) || hostname.includes(d))) {
      return 0.95;
    }
    
    if (ESTABLISHED_NEWS.some(d => hostname.endsWith(d) || hostname.includes(d))) {
      return 0.85;
    }
    
    if (hostname.endsWith('.gov') || hostname.endsWith('.edu')) {
      return 0.9;
    }
    
    if (hostname.endsWith('.org')) {
      return 0.7;
    }
    
    return 0.5;
  } catch {
    return 0.3;
  }
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace('www.', '');
  } catch {
    return url;
  }
}

function calculateRelevance(sourceText: string, claim: string): number {
  const claimNorm = claim.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sourceNorm = sourceText.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  
  const claimWords = new Set(claimNorm.split(' ').filter(w => w.length > 2));
  const sourceWords = new Set(sourceNorm.split(' ').filter(w => w.length > 2));
  
  if (claimWords.size === 0) return 0;
  
  const overlap = [...claimWords].filter(w => sourceWords.has(w)).length;
  return overlap / claimWords.size;
}

function detectStance(sourceText: string, claim: string): 'supports' | 'contradicts' | 'neutral' {
  const claimNorm = claim.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sourceNorm = sourceText.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  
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

export function extractClaims(text: string): string[] {
  const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(s => s.length > 20);
  const claims: string[] = [];
  
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/);
    if (words.length >= 5 && words.length <= 50) {
      claims.push(sentence);
    }
  }
  
  return claims;
}

export async function verifyClaim(claim: string, sources: SearchResult[]): Promise<VerificationClaim> {
  const supportingSources: VerificationSource[] = [];
  const contradictingSources: VerificationSource[] = [];
  
  for (const source of sources) {
    const citation = {
      id: crypto.randomUUID(),
      url: source.url,
      title: source.title,
      source: source.source,
      snippet: source.snippet,
      confidence: 0.8,
      accessedAt: Date.now(),
      contentHash: source.url,
      metadata: source.metadata as Citation['metadata'] || {},
    } as Citation;
    
    const domainAuthority = getDomainAuthority(source.url);
    const relevanceScore = calculateRelevance(source.snippet, claim);
    const stance = detectStance(source.snippet, claim);
    
    const verificationSource: VerificationSource = {
      citation,
      domainAuthority,
      relevanceScore,
      stance,
    };
    
    if (stance === 'supports') {
      supportingSources.push(verificationSource);
    } else if (stance === 'contradicts') {
      contradictingSources.push(verificationSource);
    }
  }
  
  const totalSources = supportingSources.length + contradictingSources.length;
  const consensusScore = totalSources > 0 
    ? supportingSources.length / totalSources 
    : 0;
  
  const avgDomainAuthority = totalSources > 0
    ? [...supportingSources, ...contradictingSources].reduce((sum, s) => sum + s.domainAuthority, 0) / totalSources
    : 0;
  
  const avgRelevance = totalSources > 0
    ? [...supportingSources, ...contradictingSources].reduce((sum, s) => sum + s.relevanceScore, 0) / totalSources
    : 0;
  
  const confidence = (consensusScore * 0.5) + (avgDomainAuthority * 0.3) + (avgRelevance * 0.2);
  
  return {
    claim,
    supportingSources,
    contradictingSources,
    consensusScore,
    confidence: Math.min(1, Math.max(0, confidence)),
  };
}

export async function crossReferenceClaims(claims: string[], allSources: SearchResult[]): Promise<VerificationClaim[]> {
  const results: VerificationClaim[] = [];
  
  for (const claim of claims) {
    const verification = await verifyClaim(claim, allSources);
    results.push(verification);
  }
  
  return results;
}

export function detectConsensus(verificationClaims: VerificationClaim[]): ConsensusResult {
  const consensus: string[] = [];
  const conflicts: string[] = [];
  
  for (const vc of verificationClaims) {
    const hasSupport = vc.supportingSources.length > 0;
    const hasContradiction = vc.contradictingSources.length > 0;
    const highConfidence = vc.confidence > 0.7;
    
    if (hasSupport && !hasContradiction && highConfidence) {
      consensus.push(vc.claim);
    } else if (hasSupport && hasContradiction) {
      conflicts.push(vc.claim);
    }
  }
  
  return { consensus, conflicts };
}

export function formatVerificationResult(claims: VerificationClaim[]): string {
  let output = '';
  
  for (const claim of claims) {
    output += `## Claim: ${claim.claim}\n\n`;
    output += `**Consensus Score:** ${(claim.consensusScore * 100).toFixed(1)}%\n`;
    output += `**Confidence:** ${(claim.confidence * 100).toFixed(1)}%\n\n`;
    
    if (claim.supportingSources.length > 0) {
      output += `### Supporting Sources (${claim.supportingSources.length})\n`;
      for (const src of claim.supportingSources) {
        output += `- [${(src.domainAuthority * 100).toFixed(0)}% authority] ${src.citation.title} (${src.citation.url})\n`;
      }
      output += '\n';
    }
    
    if (claim.contradictingSources.length > 0) {
      output += `### Contradicting Sources (${claim.contradictingSources.length})\n`;
      for (const src of claim.contradictingSources) {
        output += `- [${(src.domainAuthority * 100).toFixed(0)}% authority] ${src.citation.title} (${src.citation.url})\n`;
      }
      output += '\n';
    }
    
    output += '---\n\n';
  }
  
  return output;
}

export function getDomainAuthorityScore(url: string): number {
  return getDomainAuthority(url);
}