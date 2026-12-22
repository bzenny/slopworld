// Minimal typing for node's crypto (the sim runs under tsx; there is no @types/node here).
declare module 'crypto' { export function createHash(alg: string): { update(s: string): { digest(enc: 'hex'): string } }; }
