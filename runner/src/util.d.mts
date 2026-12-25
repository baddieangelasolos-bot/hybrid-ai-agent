export function canonicalJson(v: unknown): string;
export function signApproval(secret: string, approval: object): string;
export function signBody(secret: string, timestamp: string | number, body: string): string;
export function verifyBody(secret: string, timestamp: string, body: string, signature: string, now?: number, toleranceMs?: number): boolean;
export function safeEqual(a: string, b: string): boolean;
