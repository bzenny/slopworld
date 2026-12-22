declare module 'tracery-grammar' {
  interface Grammar { flatten(rule: string): string; addModifiers(mods: Record<string, (s: string) => string>): void; }
  const tracery: {
    createGrammar(raw: Record<string, string | string[]>): Grammar;
    baseEngModifiers: Record<string, (s: string) => string>;
    setRng(fn: () => number): void;
  };
  export default tracery;
}
