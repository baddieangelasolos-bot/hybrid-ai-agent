/* A small safe calculator. No eval: the input is tokenised and evaluated by a recursive-descent parser. */

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string };

const FUNCS: Record<string, { min: number; max: number; f: (...a: number[]) => number }> = {
  sqrt: { min: 1, max: 1, f: Math.sqrt }, cbrt: { min: 1, max: 1, f: Math.cbrt }, abs: { min: 1, max: 1, f: Math.abs },
  sin: { min: 1, max: 1, f: Math.sin }, cos: { min: 1, max: 1, f: Math.cos }, tan: { min: 1, max: 1, f: Math.tan },
  asin: { min: 1, max: 1, f: Math.asin }, acos: { min: 1, max: 1, f: Math.acos }, atan: { min: 1, max: 1, f: Math.atan }, atan2: { min: 2, max: 2, f: Math.atan2 },
  ln: { min: 1, max: 1, f: Math.log }, log: { min: 1, max: 1, f: Math.log10 }, log10: { min: 1, max: 1, f: Math.log10 }, log2: { min: 1, max: 1, f: Math.log2 }, exp: { min: 1, max: 1, f: Math.exp },
  floor: { min: 1, max: 1, f: Math.floor }, ceil: { min: 1, max: 1, f: Math.ceil }, round: { min: 1, max: 1, f: Math.round }, trunc: { min: 1, max: 1, f: Math.trunc }, sign: { min: 1, max: 1, f: Math.sign },
  min: { min: 1, max: 20, f: Math.min }, max: { min: 1, max: 20, f: Math.max }, hypot: { min: 1, max: 20, f: Math.hypot }, pow: { min: 2, max: 2, f: Math.pow }, mod: { min: 2, max: 2, f: (a, b) => a % b },
  deg: { min: 1, max: 1, f: (x) => (x * 180) / Math.PI }, rad: { min: 1, max: 1, f: (x) => (x * Math.PI) / 180 },
  fact: { min: 1, max: 1, f: (n) => factorial(n) },
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error('Factorial needs a whole number from 0 to 170.');
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s+|(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([a-z_][a-z0-9_]*)|(\*\*|[-+*\/%^(),!])|(.)/giy;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[1] !== undefined) out.push({ k: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) out.push({ k: 'id', v: m[2].toLowerCase() });
    else if (m[3] !== undefined) out.push({ k: 'op', v: m[3] === '**' ? '^' : m[3] });
    else if (m[4] !== undefined) throw new Error('Unexpected character "' + m[4] + '".');
    if (out.length > 400) throw new Error('The expression is too long.');
  }
  return out;
}

export function evaluate(src: string): number {
  if (typeof src !== 'string' || src.trim() === '') throw new Error('Write an expression, for example (12+8)*3/4.');
  if (src.length > 300) throw new Error('The expression is too long (300 characters at most).');
  const toks = tokenize(src);
  let i = 0;
  let depth = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => peek()?.k === 'op' && (peek() as { v: string }).v === v;
  const need = (v: string) => {
    if (!isOp(v)) throw new Error('Expected "' + v + '".');
    i++;
  };
  function expr(): number {
    let a = term();
    while (isOp('+') || isOp('-')) {
      const op = (toks[i++] as { v: string }).v;
      const b = term();
      a = op === '+' ? a + b : a - b;
    }
    return a;
  }
  function term(): number {
    let a = unary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const op = (toks[i++] as { v: string }).v;
      const b = unary();
      if ((op === '/' || op === '%') && b === 0) throw new Error('Division by zero.');
      a = op === '*' ? a * b : op === '/' ? a / b : a % b;
    }
    return a;
  }
  function unary(): number {
    if (isOp('-')) { i++; return -unary(); }
    if (isOp('+')) { i++; return unary(); }
    return power();
  }
  function power(): number {
    const base = postfix();
    if (isOp('^')) { i++; return Math.pow(base, unary()); }
    return base;
  }
  function postfix(): number {
    let a = atom();
    while (isOp('!')) { i++; a = factorial(a); }
    return a;
  }
  function atom(): number {
    if (++depth > 50) throw new Error('The expression is nested too deeply.');
    const t = toks[i++];
    let v: number;
    if (!t) throw new Error('The expression ends too early.');
    if (t.k === 'num') v = t.v;
    else if (t.k === 'op' && t.v === '(') { v = expr(); need(')'); }
    else if (t.k === 'id') {
      if (isOp('(')) {
        const fn = FUNCS[t.v];
        if (!fn) throw new Error('Unknown function "' + t.v + '".');
        i++;
        const args: number[] = [];
        if (!isOp(')')) { args.push(expr()); while (isOp(',')) { i++; args.push(expr()); } }
        need(')');
        if (args.length < fn.min || args.length > fn.max) throw new Error(t.v + ' takes ' + (fn.min === fn.max ? fn.min : fn.min + ' to ' + fn.max) + ' argument(s).');
        v = fn.f(...args);
      } else if (t.v in CONSTS) v = CONSTS[t.v];
      else throw new Error('Unknown name "' + t.v + '". Use * for multiplication, for example 2*(3+4).');
    } else throw new Error('Unexpected "' + (t as { v: string }).v + '".');
    depth--;
    return v;
  }
  const out = expr();
  if (i < toks.length) throw new Error('Unexpected "' + (toks[i] as { v: string | number }).v + '". Use * for multiplication.');
  if (!Number.isFinite(out)) throw new Error('The result is not a finite number.');
  return Number(out.toPrecision(15));
}
