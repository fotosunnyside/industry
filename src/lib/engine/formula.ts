/**
 * Safe quantity-formula engine.
 *
 * A small tokenizer + recursive-descent parser producing an AST that is
 * evaluated against an explicit variable map. There is no eval(), no
 * Function(), no property access and no way to reach JavaScript globals.
 *
 * Grammar:
 *   expr       := ternary
 *   ternary    := comparison ( '?' expr ':' expr )?
 *   comparison := additive ( ('<' | '<=' | '>' | '>=' | '==' | '!=') additive )?
 *   additive   := term ( ('+' | '-') term )*
 *   term       := power ( ('*' | '/' | '%') power )*
 *   power      := unary ( '^' power )?
 *   unary      := ('-' | '+') unary | primary
 *   primary    := NUMBER | IDENT | IDENT '(' args ')' | '(' expr ')'
 */

export type FormulaNode =
  | { type: "num"; value: number }
  | { type: "var"; name: string }
  | { type: "unary"; op: "-" | "+"; arg: FormulaNode }
  | { type: "binary"; op: string; left: FormulaNode; right: FormulaNode }
  | { type: "ternary"; test: FormulaNode; then: FormulaNode; else: FormulaNode }
  | { type: "call"; name: string; args: FormulaNode[] };

export class FormulaError extends Error {
  constructor(
    message: string,
    public readonly kind: "SYNTAX" | "UNKNOWN_VARIABLE" | "MISSING_VARIABLE" | "MATH" | "LIMIT",
    public readonly variable?: string,
  ) {
    super(message);
    this.name = "FormulaError";
  }
}

const MAX_FORMULA_LENGTH = 500;
const MAX_DEPTH = 40;

type FnDef = { min: number; max: number; fn: (...args: number[]) => number };

const FUNCTIONS: Record<string, FnDef> = {
  ceil: { min: 1, max: 1, fn: Math.ceil },
  floor: { min: 1, max: 1, fn: Math.floor },
  round: {
    min: 1,
    max: 2,
    fn: (x, d = 0) => {
      const p = Math.pow(10, d);
      return Math.round(x * p) / p;
    },
  },
  /** Round up to the next multiple of `step` (e.g. order full boxes). */
  roundup: { min: 2, max: 2, fn: (x, step) => (step <= 0 ? x : Math.ceil(x / step - 1e-9) * step) },
  min: { min: 1, max: 10, fn: Math.min },
  max: { min: 1, max: 10, fn: Math.max },
  abs: { min: 1, max: 1, fn: Math.abs },
  sqrt: { min: 1, max: 1, fn: Math.sqrt },
  if: { min: 3, max: 3, fn: (c, a, b) => (c !== 0 ? a : b) },
};

export const FORMULA_FUNCTIONS = Object.keys(FUNCTIONS);

type Token =
  | { t: "num"; v: number }
  | { t: "id"; v: string }
  | { t: "op"; v: string }
  | { t: "("; v: "(" }
  | { t: ")"; v: ")" }
  | { t: ","; v: "," }
  | { t: "eof"; v: "" };

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    if ((c >= "0" && c <= "9") || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      let j = i;
      while (j < src.length && /[0-9._]/.test(src[j])) j++;
      if (src[j] === "e" || src[j] === "E") {
        j++;
        if (src[j] === "+" || src[j] === "-") j++;
        while (j < src.length && /[0-9]/.test(src[j])) j++;
      }
      const raw = src.slice(i, j).replace(/_/g, "");
      const v = Number(raw);
      if (!Number.isFinite(v)) throw new FormulaError(`Invalid number "${raw}"`, "SYNTAX");
      tokens.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      tokens.push({ t: "id", v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "==", "!=", "&&", "||"].includes(two)) {
      tokens.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/%^<>?:×÷".includes(c)) {
      tokens.push({ t: "op", v: c === "×" ? "*" : c === "÷" ? "/" : c });
      i++;
      continue;
    }
    if (c === "(") {
      tokens.push({ t: "(", v: "(" });
      i++;
      continue;
    }
    if (c === ")") {
      tokens.push({ t: ")", v: ")" });
      i++;
      continue;
    }
    if (c === ",") {
      tokens.push({ t: ",", v: "," });
      i++;
      continue;
    }
    throw new FormulaError(`Unexpected character "${c}" at position ${i + 1}`, "SYNTAX");
  }
  tokens.push({ t: "eof", v: "" });
  return tokens;
}

class Parser {
  private pos = 0;
  private depth = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos];
  }
  private next(): Token {
    return this.tokens[this.pos++];
  }
  private enter() {
    if (++this.depth > MAX_DEPTH) throw new FormulaError("Formula is nested too deeply", "LIMIT");
  }
  private leave() {
    this.depth--;
  }

  parse(): FormulaNode {
    const node = this.expr();
    if (this.peek().t !== "eof") {
      throw new FormulaError(`Unexpected "${this.peek().v}"`, "SYNTAX");
    }
    return node;
  }

  private expr(): FormulaNode {
    this.enter();
    const n = this.logical();
    this.leave();
    return n;
  }

  private logical(): FormulaNode {
    let left = this.ternary();
    while (this.peek().t === "op" && (this.peek().v === "&&" || this.peek().v === "||")) {
      const op = String(this.next().v);
      const right = this.ternary();
      left = { type: "binary", op, left, right };
    }
    return left;
  }

  private ternary(): FormulaNode {
    const test = this.comparison();
    if (this.peek().t === "op" && this.peek().v === "?") {
      this.next();
      const a = this.expr();
      const colon = this.next();
      if (colon.t !== "op" || colon.v !== ":") throw new FormulaError('Expected ":" in conditional', "SYNTAX");
      const b = this.expr();
      return { type: "ternary", test, then: a, else: b };
    }
    return test;
  }

  private comparison(): FormulaNode {
    const left = this.additive();
    const tk = this.peek();
    if (tk.t === "op" && ["<", "<=", ">", ">=", "==", "!="].includes(String(tk.v))) {
      this.next();
      const right = this.additive();
      return { type: "binary", op: String(tk.v), left, right };
    }
    return left;
  }

  private additive(): FormulaNode {
    let left = this.term();
    while (this.peek().t === "op" && (this.peek().v === "+" || this.peek().v === "-")) {
      const op = String(this.next().v);
      left = { type: "binary", op, left, right: this.term() };
    }
    return left;
  }

  private term(): FormulaNode {
    let left = this.power();
    while (this.peek().t === "op" && ["*", "/", "%"].includes(String(this.peek().v))) {
      const op = String(this.next().v);
      left = { type: "binary", op, left, right: this.power() };
    }
    return left;
  }

  private power(): FormulaNode {
    const base = this.unary();
    if (this.peek().t === "op" && this.peek().v === "^") {
      this.next();
      this.enter();
      const exp = this.power();
      this.leave();
      return { type: "binary", op: "^", left: base, right: exp };
    }
    return base;
  }

  private unary(): FormulaNode {
    const tk = this.peek();
    if (tk.t === "op" && (tk.v === "-" || tk.v === "+")) {
      this.next();
      this.enter();
      const arg = this.unary();
      this.leave();
      return { type: "unary", op: tk.v as "-" | "+", arg };
    }
    return this.primary();
  }

  private primary(): FormulaNode {
    const tk = this.next();
    if (tk.t === "num") return { type: "num", value: tk.v };
    if (tk.t === "id") {
      if (this.peek().t === "(") {
        this.next();
        const name = tk.v.toLowerCase();
        const def = FUNCTIONS[name];
        if (!def) throw new FormulaError(`Unknown function "${tk.v}"`, "SYNTAX");
        const args: FormulaNode[] = [];
        if (this.peek().t !== ")") {
          args.push(this.expr());
          while (this.peek().t === ",") {
            this.next();
            args.push(this.expr());
          }
        }
        if (this.next().t !== ")") throw new FormulaError(`Expected ")" after arguments to ${name}`, "SYNTAX");
        if (args.length < def.min || args.length > def.max) {
          throw new FormulaError(`${name}() takes ${def.min === def.max ? def.min : `${def.min}–${def.max}`} argument(s)`, "SYNTAX");
        }
        return { type: "call", name, args };
      }
      return { type: "var", name: tk.v };
    }
    if (tk.t === "(") {
      const e = this.expr();
      if (this.next().t !== ")") throw new FormulaError('Expected ")"', "SYNTAX");
      return e;
    }
    throw new FormulaError(tk.t === "eof" ? "Formula ended unexpectedly" : `Unexpected "${tk.v}"`, "SYNTAX");
  }
}

const parseCache = new Map<string, FormulaNode>();

export function parseFormula(src: string): FormulaNode {
  if (typeof src !== "string" || src.trim() === "") throw new FormulaError("Formula is empty", "SYNTAX");
  if (src.length > MAX_FORMULA_LENGTH) throw new FormulaError("Formula is too long", "LIMIT");
  const cached = parseCache.get(src);
  if (cached) return cached;
  const ast = new Parser(tokenize(src)).parse();
  if (parseCache.size > 5000) parseCache.clear();
  parseCache.set(src, ast);
  return ast;
}

export function formulaVariables(src: string): string[] {
  const out = new Set<string>();
  const walk = (n: FormulaNode) => {
    switch (n.type) {
      case "var":
        out.add(n.name);
        break;
      case "unary":
        walk(n.arg);
        break;
      case "binary":
        walk(n.left);
        walk(n.right);
        break;
      case "ternary":
        walk(n.test);
        walk(n.then);
        walk(n.else);
        break;
      case "call":
        n.args.forEach(walk);
        break;
    }
  };
  walk(parseFormula(src));
  return [...out];
}

export type VariableScope = Record<string, number | null | undefined>;

function evalNode(n: FormulaNode, scope: VariableScope): number {
  switch (n.type) {
    case "num":
      return n.value;
    case "var": {
      if (!Object.prototype.hasOwnProperty.call(scope, n.name)) {
        throw new FormulaError(`Unknown variable "${n.name}"`, "UNKNOWN_VARIABLE", n.name);
      }
      const v = scope[n.name];
      if (v === null || v === undefined || !Number.isFinite(v)) {
        throw new FormulaError(`Measurement required: ${n.name}`, "MISSING_VARIABLE", n.name);
      }
      return v;
    }
    case "unary":
      return n.op === "-" ? -evalNode(n.arg, scope) : evalNode(n.arg, scope);
    case "ternary":
      return evalNode(n.test, scope) !== 0 ? evalNode(n.then, scope) : evalNode(n.else, scope);
    case "call": {
      const args = n.args.map((a) => evalNode(a, scope));
      return FUNCTIONS[n.name].fn(...args);
    }
    case "binary": {
      const l = evalNode(n.left, scope);
      const r = evalNode(n.right, scope);
      switch (n.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          if (r === 0) throw new FormulaError("Division by zero", "MATH");
          return l / r;
        case "%":
          if (r === 0) throw new FormulaError("Division by zero", "MATH");
          return l % r;
        case "^":
          return Math.pow(l, r);
        case "<":
          return l < r ? 1 : 0;
        case "<=":
          return l <= r ? 1 : 0;
        case ">":
          return l > r ? 1 : 0;
        case ">=":
          return l >= r ? 1 : 0;
        case "==":
          return Math.abs(l - r) < 1e-9 ? 1 : 0;
        case "!=":
          return Math.abs(l - r) >= 1e-9 ? 1 : 0;
        case "&&":
          return l !== 0 && r !== 0 ? 1 : 0;
        case "||":
          return l !== 0 || r !== 0 ? 1 : 0;
      }
      throw new FormulaError(`Unknown operator ${n.op}`, "SYNTAX");
    }
  }
}

export function evaluateFormula(src: string, scope: VariableScope): number {
  const result = evalNode(parseFormula(src), scope);
  if (!Number.isFinite(result)) throw new FormulaError("Formula produced an invalid number", "MATH");
  return result;
}

/** Validates a formula against a set of allowed variable names without evaluating it. */
export function validateFormula(src: string, allowedVariables: string[]): { ok: true } | { ok: false; error: string } {
  try {
    const vars = formulaVariables(src);
    const allowed = new Set(allowedVariables);
    const unknown = vars.filter((v) => !allowed.has(v));
    if (unknown.length) return { ok: false, error: `Unknown variable(s): ${unknown.join(", ")}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Invalid formula" };
  }
}
