// Runs IEC 61131-3 Structured Text in JavaScript.
// It covers the part of the language this project uses and checks types strictly,
// so a program that passes here has no undeclared names, unsafe conversions or writes to constants.

const INT_INFO = {
  SINT: [8, 1], INT: [16, 1], DINT: [32, 1], USINT: [8, 0], UINT: [16, 0], UDINT: [32, 0], BYTE: [8, 0], WORD: [16, 0], DWORD: [32, 0],
};
const ELEM = new Set([...Object.keys(INT_INFO), 'BOOL', 'REAL', 'LREAL', 'TIME', 'STRING']);
const isInt = (t) => typeof t === 'string' && (t in INT_INFO || t === 'ANY_INT');
const isReal = (t) => t === 'REAL' || t === 'LREAL' || t === 'ANY_REAL';
const isNum = (t) => isInt(t) || isReal(t);
const tname = (t) => (typeof t === 'string' ? t : t.k === 'array' ? `ARRAY OF ${tname(t.of)}` : t.name);

const KW = new Set(`TYPE END_TYPE STRUCT END_STRUCT VAR VAR_INPUT VAR_OUTPUT VAR_IN_OUT VAR_GLOBAL VAR_TEMP CONSTANT RETAIN PERSISTENT END_VAR
FUNCTION END_FUNCTION FUNCTION_BLOCK END_FUNCTION_BLOCK PROGRAM END_PROGRAM ARRAY OF IF THEN ELSIF ELSE END_IF CASE END_CASE FOR TO BY DO END_FOR
WHILE END_WHILE REPEAT UNTIL END_REPEAT RETURN EXIT CONTINUE AND OR XOR NOT MOD TRUE FALSE AND_THEN OR_ELSE`.split(/\s+/));

export class StError extends Error {
  constructor(file, line, msg) { super(`${file}:${line}: ${msg}`); this.file = file; this.line = line; }
}

// ---------------------------------------------------------------- lexer
function lex(src, file) {
  const out = []; let i = 0, line = 1, bol = 0;
  const fail = (m) => { throw new StError(file, line, m); };
  const push = (t, v, s, x) => out.push({ t, v, line, col: s - bol, len: i - s, ...x });
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; bol = i; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('(*', i) || c === '{') {
      const end = c === '{' ? '}' : '*)', j = src.indexOf(end, i);
      if (j < 0) fail('comment is not closed');
      for (; i < j; i++) if (src[i] === '\n') { line++; bol = i + 1; }
      i += end.length; continue;
    }
    const s = i;
    let m;
    const rest = src.slice(i, i + 80);
    if ((m = /^(?:T|TIME)#((?:\d+(?:\.\d+)?(?:ms|s|m|h))+)/i.exec(rest))) {
      let ms = 0;
      for (const p of m[1].matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/gi)) ms += p[1] * { ms: 1, s: 1000, m: 60000, h: 3600000 }[p[2].toLowerCase()];
      i += m[0].length; push('time', ms, s); continue;
    }
    if ((m = /^16#([0-9A-F_]+)/i.exec(rest))) { i += m[0].length; push('int', parseInt(m[1].replace(/_/g, ''), 16), s); continue; }
    if ((m = /^\d[\d_]*(\.\d+)?(E[+-]?\d+)?/i.exec(rest))) {
      i += m[0].length; push(m[1] || m[2] ? 'real' : 'int', Number(m[0].replace(/_/g, '')), s); continue;
    }
    if ((m = /^[A-Za-z_]\w*/.exec(rest))) {
      i += m[0].length; const u = m[0].toUpperCase();
      push(KW.has(u) ? 'kw' : 'id', KW.has(u) ? u : m[0], s); continue;
    }
    if (c === "'") { i++; while (src[i] !== "'") { if (src[i] === '\n' || i >= src.length) fail('string is not closed'); i++; } i++; push('str', src.slice(s + 1, i - 1), s); continue; }
    if (src.startsWith('**', i)) fail('many PLC tools have no ** operator, use EXPT or multiply');
    const op = [':=', '=>', '<=', '>=', '<>', '..'].find((o) => src.startsWith(o, i)) || c;
    if (!'+-*/=<>()[]:;,.&'.includes(c)) fail(`unexpected character "${c}"`);
    i += op.length; push('op', op, s);
  }
  out.push({ t: 'eof', v: 'end of file', line, col: 0, len: 0 });
  return out;
}

// ---------------------------------------------------------------- parser
class Parser {
  constructor(src, file) { this.src = src; this.file = file; this.tk = lex(src, file); this.p = 0; }
  get c() { return this.tk[this.p]; }
  fail(m, t = this.c) { throw new StError(this.file, t.line, m); }
  is(v) { return (this.c.t === 'op' || this.c.t === 'kw') && this.c.v === v; }
  eat(v) { if (this.is(v)) return this.tk[this.p++]; return null; }
  need(v) { return this.eat(v) || this.fail(`expected "${v}" but found "${this.c.v}"`); }
  id() { if (this.c.t !== 'id') this.fail(`expected a name but found "${this.c.v}"`); return this.tk[this.p++]; }

  file_() {
    const out = [];
    while (this.c.t !== 'eof') {
      if (this.is('TYPE')) out.push(this.type_());
      else if (this.is('VAR_GLOBAL')) out.push({ k: 'gvl', name: this.file.replace(/^.*\//, '').replace(/\.st$/i, ''), vars: this.vars(), file: this.file });
      else if (this.is('FUNCTION') || this.is('FUNCTION_BLOCK') || this.is('PROGRAM')) out.push(this.pou());
      else this.fail(`unexpected "${this.c.v}"`);
    }
    return out;
  }
  type_() {
    this.need('TYPE'); const n = this.id(); this.need(':'); let d;
    if (this.eat('STRUCT')) {
      const fields = []; while (!this.eat('END_STRUCT')) fields.push(...this.decl('field'));
      d = { k: 'struct', name: n.v, fields };
    } else {
      this.need('('); const vals = []; let next = 0;
      do {
        const v = this.id(); if (this.eat(':=')) { const neg = this.eat('-'); next = this.tk[this.p++].v * (neg ? -1 : 1); }
        vals.push([v.v, next++]);
      } while (this.eat(','));
      this.need(')'); if (this.c.t === 'id') this.p++; this.need(';');
      d = { k: 'enum', name: n.v, vals };
    }
    this.need('END_TYPE'); return { ...d, line: n.line, file: this.file };
  }
  vars() {
    const kind = this.tk[this.p++].v; let constant = false;
    for (;;) { if (this.eat('CONSTANT')) constant = true; else if (!(this.eat('RETAIN') || this.eat('PERSISTENT'))) break; }
    const out = []; while (!this.eat('END_VAR')) out.push(...this.decl(kind, constant)); return out;
  }
  decl(kind, constant = false) {
    const names = [this.id()]; while (this.eat(',')) names.push(this.id());
    this.need(':'); const type = this.typeRef(); let init = null;
    if (this.eat(':=')) init = this.init(); this.need(';');
    return names.map((n) => ({ name: n.v, line: n.line, tok: n, type, init, kind, constant }));
  }
  typeRef() {
    if (this.eat('ARRAY')) {
      this.need('['); const dims = [];
      do { const lo = this.expr(); this.need('..'); dims.push([lo, this.expr()]); } while (this.eat(','));
      this.need(']'); this.need('OF');
      return dims.reduceRight((of, [lo, hi]) => ({ k: 'arr', lo, hi, of }), this.typeRef());
    }
    const n = this.id(); if (n.v.toUpperCase() === 'STRING' && this.eat('(')) { this.expr(); this.need(')'); }
    return { k: 'name', name: n.v, line: n.line };
  }
  init() {
    if (this.is('[')) { this.p++; const a = [this.init()]; while (this.eat(',')) a.push(this.init()); this.need(']'); return { k: 'ainit', a, line: this.c.line }; }
    if (this.is('(') && this.tk[this.p + 1].t === 'id' && this.tk[this.p + 2].v === ':=') {
      this.p++; const f = [];
      do { const n = this.id(); this.need(':='); f.push([n, this.init()]); } while (this.eat(','));
      this.need(')'); return { k: 'sinit', f, line: this.c.line };
    }
    return this.expr();
  }
  pou() {
    const kind = this.tk[this.p++].v, n = this.id(); let ret = null;
    if (kind === 'FUNCTION') { this.need(':'); ret = this.typeRef(); }
    const vars = []; while (this.c.t === 'kw' && this.c.v.startsWith('VAR')) vars.push(...this.vars());
    const bodyTok = this.c, body = this.block([`END_${kind}`]); const endTok = this.need(`END_${kind}`);
    return { k: 'pou', kind, name: n.v, line: n.line, ret, vars, body, bodyLine: bodyTok.line, endLine: endTok.line, file: this.file };
  }
  block(ends) { const out = []; while (!ends.some((e) => this.is(e))) { if (this.c.t === 'eof') this.fail(`missing ${ends[0]}`); const s = this.stmt(); if (s) out.push(s); } return out; }
  stmt() {
    const t = this.c, line = t.line;
    if (this.eat(';')) return null;
    if (this.eat('IF')) {
      const arms = [[this.expr(), (this.need('THEN'), this.block(['ELSIF', 'ELSE', 'END_IF']))]]; let other = null;
      while (this.eat('ELSIF')) arms.push([this.expr(), (this.need('THEN'), this.block(['ELSIF', 'ELSE', 'END_IF']))]);
      if (this.eat('ELSE')) other = this.block(['END_IF']);
      this.need('END_IF'); this.need(';'); return { k: 'if', arms, other, line };
    }
    if (this.eat('CASE')) {
      const on = this.expr(); this.need('OF'); const arms = []; let other = null;
      const label = () => {                       // look ahead for "a, b..c :" without consuming a statement
        let q = this.p; while (!(this.tk[q].t === 'op' && [';', ':=', '('].includes(this.tk[q].v)) && this.tk[q].t !== 'eof' && this.tk[q].t !== 'kw') { if (this.tk[q].v === ':') return true; q++; } return false;
      };
      while (!this.is('END_CASE')) {
        if (this.eat('ELSE')) { other = this.block(['END_CASE']); break; }
        const labels = []; do { const a = this.expr(); labels.push(this.eat('..') ? [a, this.expr()] : [a]); } while (this.eat(','));
        this.need(':'); const body = [];
        while (!this.is('END_CASE') && !this.is('ELSE') && !label()) { const s = this.stmt(); if (s) body.push(s); }
        arms.push([labels, body]);
      }
      this.need('END_CASE'); this.need(';'); return { k: 'case', on, arms, other, line };
    }
    if (this.eat('FOR')) {
      const v = this.postfix(); this.need(':='); const a = this.expr(); this.need('TO'); const b = this.expr(); const by = this.eat('BY') ? this.expr() : null;
      this.need('DO'); const body = this.block(['END_FOR']); this.need('END_FOR'); this.need(';'); return { k: 'for', v, a, b, by, body, line };
    }
    if (this.eat('WHILE')) { const e = this.expr(); this.need('DO'); const body = this.block(['END_WHILE']); this.need('END_WHILE'); this.need(';'); return { k: 'while', e, body, line }; }
    if (this.eat('REPEAT')) { const body = this.block(['UNTIL']); this.need('UNTIL'); const e = this.expr(); this.need('END_REPEAT'); this.need(';'); return { k: 'repeat', e, body, line }; }
    for (const w of ['RETURN', 'EXIT', 'CONTINUE']) if (this.eat(w)) { this.need(';'); return { k: w.toLowerCase(), line }; }
    const l = this.postfix();
    if (this.eat(':=')) { const r = this.expr(); this.need(';'); return { k: 'assign', l, r, line }; }
    if (l.k !== 'call') this.fail(`expected ":=" but found "${this.c.v}"`);
    this.need(';'); return { k: 'callstmt', e: l, line };
  }
  bin(next, ops) { let a = next.call(this); for (;;) { const o = ops.find((x) => this.is(x)); if (!o) return a; const line = this.c.line; this.p++; a = { k: 'bin', op: o === '&' ? 'AND' : o, a, b: next.call(this), line }; } }
  expr() { return this.bin(this.xor, ['OR', 'OR_ELSE']); }
  xor() { return this.bin(this.and, ['XOR']); }
  and() { return this.bin(this.eq, ['AND', '&', 'AND_THEN']); }
  eq() { return this.bin(this.rel, ['=', '<>']); }
  rel() { return this.bin(this.add, ['<', '>', '<=', '>=']); }
  add() { return this.bin(this.mul, ['+', '-']); }
  mul() { return this.bin(this.un, ['*', '/', 'MOD']); }
  un() {
    const line = this.c.line;
    if (this.eat('-')) return { k: 'neg', a: this.un(), line };
    if (this.eat('+')) return this.un();
    if (this.eat('NOT')) return { k: 'not', a: this.un(), line };
    return this.postfix();
  }
  postfix() {
    const t = this.c, line = t.line; let e;
    if (['int', 'real', 'time', 'str'].includes(t.t)) { this.p++; return { k: 'lit', t: t.t, v: t.v, line }; }
    if (this.eat('TRUE')) return { k: 'lit', t: 'bool', v: true, line };
    if (this.eat('FALSE')) return { k: 'lit', t: 'bool', v: false, line };
    if (this.eat('(')) { const x = this.expr(); this.need(')'); return x; }
    e = { k: 'id', name: this.id().v, tok: t, line };
    for (;;) {
      if (this.eat('.')) { const n = this.id(); e = { k: 'mem', o: e, name: n.v, tok: e.tok, end: n, line }; }
      else if (this.eat('[')) {
        const ix = []; do ix.push(this.expr()); while (this.eat(','));
        const end = this.need(']'); for (const x of ix) e = { k: 'idx', o: e, i: x, tok: e.tok, end, line };
      }
      else if (this.is('(')) {
        this.p++; const args = [];
        if (!this.is(')')) do {
          if (this.c.t === 'id' && [':=', '=>'].includes(this.tk[this.p + 1].v)) { const n = this.id(), out = this.tk[this.p++].v === '=>'; args.push({ n: n.v, out, e: this.expr() }); }
          else args.push({ n: null, e: this.expr() });
        } while (this.eat(','));
        this.need(')'); e = { k: 'call', f: e, args, line };
      } else return e;
    }
  }
}

// ---------------------------------------------------------------- built-in functions and blocks
const M1 = { SQRT: 'rt.sqrt', SIN: 'Math.sin', COS: 'Math.cos', TAN: 'Math.tan', ASIN: 'rt.asin', ACOS: 'rt.acos', ATAN: 'Math.atan', EXP: 'Math.exp', LN: 'rt.ln' };
const STD_FB = {
  TON: { in: { IN: 'BOOL', PT: 'TIME' }, out: { Q: 'BOOL', ET: 'TIME' }, v: { M: false, ST: 0 }, run: (s, now) => { if (!s.IN) { s.M = false; s.Q = false; s.ET = 0; } else { if (!s.M) { s.M = true; s.ST = now; } s.ET = Math.min(now - s.ST, s.PT); s.Q = s.ET >= s.PT; } } },
  TOF: { in: { IN: 'BOOL', PT: 'TIME' }, out: { Q: 'BOOL', ET: 'TIME' }, v: { M: false, ST: 0 }, run: (s, now) => { if (s.IN) { s.M = true; s.Q = true; s.ET = 0; s.ST = now; } else if (s.M) { s.ET = Math.min(now - s.ST, s.PT); if (s.ET >= s.PT) { s.Q = false; s.M = false; } } } },
  R_TRIG: { in: { CLK: 'BOOL' }, out: { Q: 'BOOL' }, v: { M: false }, run: (s) => { s.Q = s.CLK && !s.M; s.M = s.CLK; } },
  F_TRIG: { in: { CLK: 'BOOL' }, out: { Q: 'BOOL' }, v: { M: true }, run: (s) => { s.Q = !s.CLK && !s.M; s.M = !s.CLK; } },
};

const rt = {
  now: 0,
  stop(m) { throw new Error(`PLC stopped: ${m}`); },
  div(a, b) { return b === 0 ? this.stop('division by zero') : a / b; },
  idiv(a, b) { return b === 0 ? this.stop('division by zero') : Math.trunc(a / b); },
  mod(a, b) { return b === 0 ? this.stop('division by zero') : a % b; },
  ix(i, lo, hi) { return i < lo || i > hi ? this.stop(`array index ${i} outside ${lo}..${hi}`) : i - lo; },
  sqrt(x) { return x < 0 ? this.stop('SQRT of a negative number') : Math.sqrt(x); },
  ln(x) { return x <= 0 ? this.stop('LN of zero or less') : Math.log(x); },
  asin(x) { return Math.abs(x) > 1 ? this.stop('ASIN outside -1..1') : Math.asin(x); },
  acos(x) { return Math.abs(x) > 1 ? this.stop('ACOS outside -1..1') : Math.acos(x); },
  fin(x) { return Number.isFinite(x) ? x : this.stop('calculation gave no valid number'); },
};
const wrap = (t, js) => {
  if (t === 'REAL') return `rt.fin(Math.fround(${js}))`; if (t === 'LREAL') return `rt.fin(${js})`;
  if (!(t in INT_INFO)) return js; const [b, s] = INT_INFO[t];
  return b === 32 ? (s ? `((${js})|0)` : `((${js})>>>0)`) : s ? `((${js})<<${32 - b}>>${32 - b})` : `((${js})&${2 ** b - 1})`;
};
// Same result, without the call, when the type cannot hold a bad value.
const RANGE = (t) => { const [b, s] = INT_INFO[t]; return s ? [-(2 ** (b - 1)), 2 ** (b - 1) - 1] : [0, 2 ** b - 1]; };

function assignable(d, s) {
  if (d === s) return true;
  if (typeof d === 'object') return typeof s === 'object' && s.k === d.k && (d.k === 'array' ? d.lo === s.lo && d.hi === s.hi && assignable(d.of, s.of) : d.name === s.name);
  if (typeof s === 'object') return s.k === 'enum' && d === 'INT';
  if (s === 'ANY_INT') return isNum(d);
  if (d === 'ANY_INT' || d === 'ANY_REAL') return false;
  if (s === 'ANY_REAL') return isReal(d);
  if (d === 'LREAL') return isInt(s) || s === 'REAL';
  if (d === 'REAL') return isInt(s) && INT_INFO[s][0] <= 16;
  if (isInt(d) && isInt(s)) { const a = RANGE(d), b = RANGE(s); return a[0] <= b[0] && a[1] >= b[1]; }
  return false;
}
function common(a, b) { if (assignable(a, b)) return a; if (assignable(b, a)) return b; return isNum(a) && isNum(b) && isReal(a) !== isReal(b) ? 'LREAL' : null; }

// ---------------------------------------------------------------- compiler
export class Plc {
  // files: [{ name, text }]. cycle: task time in ms.
  constructor(files, { cycle = 10, main = 'PRG_Main' } = {}) {
    this.cycle_ms = cycle; this.files = files; this.types = {}; this.pous = {}; this.gvls = {}; this.refs = {}; this.rt = Object.create(rt); this.rt.now = 0; this.cycles = 0;
    const units = files.flatMap((f) => new Parser(f.text, f.name).file_());
    const add = (tab, u) => { const k = u.name.toLowerCase(); if (this.types[k] || this.pous[k] || this.gvls[k]) throw new StError(u.file, u.line || 1, `${u.name} is declared twice`); tab[k] = u; };
    for (const u of units) add(u.k === 'pou' ? this.pous : u.k === 'gvl' ? this.gvls : this.types, u);
    this.units = units;
    for (const g of Object.values(this.gvls)) this._scopeVars(g, g.file, true);
    for (const t of Object.values(this.types)) if (t.k === 'struct') this._scopeVars(t, t.file);
    for (const p of Object.values(this.pous)) this._scopeVars(p, p.file);
    for (const p of Object.values(this.pous)) if (p.ret) p.retType = this._type(p.ret, p.file);
    let js = 'const F={};\n';
    for (const p of Object.values(this.pous)) js += this._pou(p);
    js += 'return F;'; this.js = js;
    this.G = {};
    for (const g of Object.values(this.gvls)) this.G[g.name] = this._instance(g);
    this.F = new Function('G', 'rt', 'STD', 'mk', js)(this.G, this.rt, STD_FB, (t) => this._default(t));
    for (const p of Object.values(this.pous)) if (p.locT) this.F[p.name].t = p.locT;
    const m = this.pous[main.toLowerCase()]; if (!m) throw new Error(`no program called ${main}`);
    this.main = this.F[m.name]; this.inst = this._instance(m); this.mainName = m.name;
  }
  cycle() { this.rt.now += this.cycle_ms; this.cycles++; this.main(this.inst); }

  _scopeVars(u, file, global) {
    u.tab = {}; u.file = file;
    for (const v of u.vars || u.fields) {
      const k = v.name.toLowerCase(); if (u.tab[k]) throw new StError(file, v.line, `${v.name} is declared twice`);
      v.T = this._type(v.type, file); v.global = global; u.tab[k] = v; v.file = file;
    }
  }
  _type(t, file) {
    if (t.k === 'arr') {
      const c = (e) => { const r = this._const(e, file); if (!Number.isInteger(r)) throw new StError(file, e.line, 'array limits must be whole constants'); return r; };
      return { k: 'array', lo: c(t.lo), hi: c(t.hi), of: this._type(t.of, file) };
    }
    const u = t.name.toUpperCase(); if (ELEM.has(u)) return u; if (STD_FB[u]) return { k: 'fb', name: u, std: STD_FB[u] };
    const k = t.name.toLowerCase(); if (this.types[k]) return this.types[k];
    const p = this.pous[k]; if (p && p.kind === 'FUNCTION_BLOCK') return { k: 'fb', name: p.name, pou: p };
    throw new StError(file, t.line, `unknown type ${t.name}`);
  }
  // Constant expressions, for initial values and array limits
  _const(e, file) {
    const err = (m) => { throw new StError(file, e.line, m); };
    switch (e.k) {
      case 'lit': return e.v;
      case 'neg': return -this._const(e.a, file);
      case 'bin': { const a = this._const(e.a, file), b = this._const(e.b, file); const r = { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[e.op]; if (r === undefined) err('not a constant'); return r; }
      case 'mem': {
        if (e.o.k !== 'id') err('not a constant');
        const t = this.types[e.o.name.toLowerCase()];
        if (t && t.k === 'enum') { const v = t.vals.find((x) => x[0].toLowerCase() === e.name.toLowerCase()); if (!v) err(`${t.name} has no value ${e.name}`); return v[1]; }
        const g = this.gvls[e.o.name.toLowerCase()], v = g && (g.vars.find((x) => x.name.toLowerCase() === e.name.toLowerCase()));
        if (!v || !v.constant) err(`${e.o.name}.${e.name} is not a constant`); return this._const(v.init, file);
      }
      default: return err('not a constant');
    }
  }
  _default(T, init, file) {
    if (T.k === 'array') {
      const n = T.hi - T.lo + 1;
      if (init && (init.k !== 'ainit' || init.a.length !== n)) throw new StError(file, init.line, `expected ${n} initial values`);
      return Array.from({ length: n }, (_, i) => this._default(T.of, init && init.a[i], file));
    }
    if (T.k === 'struct') {
      const o = {}; const g = {}; if (init) for (const [n, e] of init.f) { const k = n.v.toLowerCase(); if (!T.tab[k]) throw new StError(file, n.line, `${T.name} has no field ${n.v}`); g[k] = e; }
      for (const f of T.fields) { const e = g[f.name.toLowerCase()]; o[f.name] = this._default(f.T, e || f.init, e ? file : f.file); } return o;
    }
    if (T.k === 'fb') { if (T.std) { const o = {}; for (const [k, t] of [...Object.entries(T.std.in), ...Object.entries(T.std.out)]) o[k] = t === 'BOOL' ? false : 0; return { ...o, ...T.std.v }; } return this._instance(T.pou); }
    if (T.k === 'enum') return init ? this._const(init, file) : T.vals[0][1];
    if (init) {
      const v = this._const(init, file), t = init.k === 'lit' ? { int: 'ANY_INT', real: 'ANY_REAL', bool: 'BOOL', time: 'TIME', str: 'STRING' }[init.t] : typeof v === 'number' ? (Number.isInteger(v) && isInt(T) ? 'ANY_INT' : 'ANY_REAL') : 'BOOL';
      if (!assignable(T, t)) throw new StError(file, init.line, `cannot start a ${tname(T)} with this value`); return v;
    }
    return T === 'BOOL' ? false : T === 'STRING' ? '' : 0;
  }
  _instance(u) { const o = {}; for (const v of u.vars) o[v.name] = v.kind === 'VAR_IN_OUT' ? null : this._default(v.T, v.init, u.file); return o; }

  // ---- code generation
  _pou(p) {
    this.cur = p; this.refs[p.file] = []; this.tmp = 0;
    const isF = p.kind === 'FUNCTION', b = this._block(p.body);
    if (!isF) return `F.${p.name}=function(self){\n${b}};\n`;
    const ins = p.vars.filter((v) => v.kind === 'VAR_INPUT' || v.kind === 'VAR_IN_OUT'), loc = p.vars.filter((v) => !ins.includes(v));
    const init = loc.map((v) => `self.${v.name}=${typeof v.T === 'object' && v.T.k !== 'enum' ? `mk(${`F.${p.name}.t.${v.name}`})` : JSON.stringify(this._default(v.T, v.init, p.file))};`).join('');
    const t = loc.filter((v) => typeof v.T === 'object' && v.T.k !== 'enum'); p.locT = Object.fromEntries(t.map((v) => [v.name, v.T]));
    return `F.${p.name}=function(${ins.map((v) => `$${v.name}`).join(',')}){const self=F.${p.name}.last={${ins.map((v) => `${v.name}:$${v.name}`).join(',')}};${init}self.${p.name}=${JSON.stringify(this._default(p.retType, null, p.file))};\n${b.replace(/\breturn;/g, `return self.${p.name};`)}return self.${p.name};};\n`;
  }
  // Copy a structure or array field by field
  _copy(T, d, s) {
    if (T.k === 'fb') return `throw new Error('function blocks cannot be copied');`;
    if (typeof T === 'string' || T.k === 'enum') return `${d}=${s};`;
    const n = this.tmp++, a = `d${n}`, b = `s${n}`;
    const parts = T.k === 'array' ? Array.from({ length: T.hi - T.lo + 1 }, (_, i) => this._copy(T.of, `${a}[${i}]`, `${b}[${i}]`)) : T.fields.map((f) => this._copy(f.T, `${a}.${f.name}`, `${b}.${f.name}`));
    return `{const ${a}=${d},${b}=${s};${parts.join('')}}`;
  }
  _block(l) { return l.map((s) => this._stmt(s)).join(''); }
  err(e, m) { throw new StError(this.cur.file, e.line, m); }
  bool(e) { const x = this._ex(e); if (x.T !== 'BOOL') this.err(e, `expected BOOL but this is ${tname(x.T)}`); return x.js; }
  _stmt(s) {
    switch (s.k) {
      case 'assign': {
        const l = this._ex(s.l, true), r = this._ex(s.r);
        if (!assignable(l.T, r.T)) this.err(s, `cannot assign ${tname(r.T)} to ${tname(l.T)}`);
        this._range(s, l.T, s.r);
        if (typeof l.T === 'object' && l.T.k !== 'enum') return `${this._copy(l.T, l.js, r.js)}\n`;
        return `${l.js}=${l.T === r.T && !isNum(l.T) ? r.js : wrap(l.T, r.js)};\n`;
      }
      case 'callstmt': { const x = this._ex(s.e, false, true); return `${x.js};\n`; }
      case 'if': return s.arms.map(([c, b], i) => `${i ? 'else ' : ''}if(${this.bool(c)}){\n${this._block(b)}}`).join('') + (s.other ? `else{\n${this._block(s.other)}}` : '') + '\n';
      case 'case': {
        const on = this._ex(s.on), v = `j${this.tmp++}`; const seen = new Set();
        const lab = (e) => { const x = this._ex(e); if (!assignable(on.T, x.T) && !assignable(x.T, on.T)) this.err(e, 'case label has the wrong type'); const c = this._const(e, this.cur.file); if (seen.has(c)) this.err(e, 'case label is used twice'); seen.add(c); return c; };
        return `{const ${v}=${on.js};` + s.arms.map(([ls, b], i) => `${i ? 'else ' : ''}if(${ls.map((l) => (l.length > 1 ? `(${v}>=${lab(l[0])}&&${v}<=${lab(l[1])})` : `${v}===${lab(l[0])}`)).join('||')}){\n${this._block(b)}}`).join('') + (s.other ? `else{\n${this._block(s.other)}}` : '') + '}\n';
      }
      case 'for': {
        const v = this._ex(s.v, true), a = this._ex(s.a), b = this._ex(s.b); if (!isInt(v.T) || !isInt(a.T) || !isInt(b.T)) this.err(s, 'FOR needs whole numbers');
        const by = s.by ? this._const(s.by, this.cur.file) : 1, e = `j${this.tmp++}`;
        return `{const ${e}=${b.js};for(${v.js}=${a.js};${v.js}${by > 0 ? '<=' : '>='}${e};${v.js}+=${by}){\n${this._block(s.body)}}}\n`;
      }
      case 'while': return `while(${this.bool(s.e)}){\n${this._block(s.body)}}\n`;
      case 'repeat': return `do{\n${this._block(s.body)}}while(!(${this.bool(s.e)}));\n`;
      case 'return': return 'return;\n'; case 'exit': return 'break;\n'; default: return 'continue;\n';
    }
  }
  _range(at, T, e) { if (e.k === 'lit' && e.t === 'int' && isInt(T)) { const r = RANGE(T); if (e.v < r[0] || e.v > r[1]) this.err(at, `${e.v} does not fit in ${T}`); } }

  _ref(e, x) {                               // remember scalar variables so the screen can show live values
    if (typeof x.T === 'string' || x.T.k === 'enum') this.refs[this.cur.file].push({ line: e.tok.line, col: e.tok.col, end: e.end ? { line: e.end.line, col: e.end.col + e.end.len } : { line: e.tok.line, col: e.tok.col + e.tok.len }, js: x.view || x.js, T: x.T });
    return x;
  }
  _ex(e, write = false, stmt = false) {
    const x = this._ex2(e, write, stmt);
    if (['id', 'mem', 'idx'].includes(e.k) && x.v) this._ref(e, x);
    return x;
  }
  _ex2(e, write, stmt) {
    const p = this.cur;
    switch (e.k) {
      case 'lit': return { T: { int: 'ANY_INT', real: 'ANY_REAL', bool: 'BOOL', time: 'TIME', str: 'STRING' }[e.t], js: JSON.stringify(e.v) };
      case 'id': {
        const k = e.name.toLowerCase(), v = p.tab[k];
        if (v) {
          if (write && v.constant) this.err(e, `${v.name} is a constant`);
          if (write && v.kind === 'VAR_INPUT') this.err(e, `${v.name} is an input and is only set by the caller`);
          return { T: v.T, js: `self.${v.name}`, v };
        }
        if (p.kind === 'FUNCTION' && k === p.name.toLowerCase()) return { T: p.retType, js: `self.${p.name}`, v: { name: p.name } };
        return this.err(e, `${e.name} is not declared`);
      }
      case 'mem': {
        if (e.o.k === 'id' && !p.tab[e.o.name.toLowerCase()]) {
          const n = e.o.name.toLowerCase(), t = this.types[n], g = this.gvls[n];
          if (t && t.k === 'enum') return { T: t, js: String(this._const(e, p.file)) };
          if (g) {
            const v = g.tab[e.name.toLowerCase()]; if (!v) this.err(e, `${g.name} has no variable ${e.name}`);
            if (write && v.constant) this.err(e, `${g.name}.${v.name} is a constant`);
            // Plain constants are written into the code as numbers. The screen still finds them by name.
            const view = `G.${g.name}.${v.name}`;
            return { T: v.T, js: v.constant && (typeof v.T === 'string') ? `(${JSON.stringify(this._const(v.init, g.file))})` : view, view, v };
          }
        }
        const o = this._ex2(e.o, write && e.o.k !== 'id' ? write : false, false), T = o.T, k = e.name.toLowerCase();
        if (write && o.v && o.v.constant) this.err(e, `${o.v.name} is a constant`);
        if (T.k === 'struct') { const f = T.tab[k]; if (!f) this.err(e, `${T.name} has no field ${e.name}`); return { T: f.T, js: `${o.js}.${f.name}`, v: o.v }; }
        if (T.k === 'fb' && T.std) { const n = e.name.toUpperCase(), t = T.std.in[n] || T.std.out[n]; if (!t) this.err(e, `${T.name} has no ${e.name}`); return { T: t, js: `${o.js}.${n}`, v: o.v }; }
        if (T.k === 'fb') { const f = T.pou.tab[k]; if (!f || !['VAR_INPUT', 'VAR_OUTPUT'].includes(f.kind)) this.err(e, `${T.name} has no input or output ${e.name}`); if (write && f.kind !== 'VAR_INPUT') this.err(e, `${T.name}.${f.name} is an output`); return { T: f.T, js: `${o.js}.${f.name}`, v: o.v }; }
        return this.err(e, `${tname(T)} has no members`);
      }
      case 'idx': {
        const o = this._ex2(e.o, write, false), i = this._ex(e.i); if (o.T.k !== 'array') this.err(e, 'only arrays can be indexed'); if (!isInt(i.T)) this.err(e, 'array index must be a whole number');
        return { T: o.T.of, js: `${o.js}[rt.ix(${i.js},${o.T.lo},${o.T.hi})]`, v: o.v };
      }
      case 'neg': { const a = this._ex(e.a); if (!isNum(a.T)) this.err(e, 'minus needs a number'); return { T: a.T, js: `(-${a.js})` }; }
      case 'not': { const a = this._ex(e.a); if (a.T !== 'BOOL') this.err(e, 'NOT needs a BOOL'); return { T: 'BOOL', js: `(!${a.js})` }; }
      case 'bin': return this._bin(e);
      case 'call': return this._call(e, stmt);
      default: return this.err(e, 'cannot be used here');
    }
  }
  _bin(e) {
    const a = this._ex(e.a), b = this._ex(e.b), o = e.op;
    if (['AND', 'OR', 'XOR', 'AND_THEN', 'OR_ELSE'].includes(o)) {
      if (a.T !== 'BOOL' || b.T !== 'BOOL') this.err(e, `${o} needs two BOOL values`);
      // Plain AND and OR evaluate both sides, as on the PLC.
      return { T: 'BOOL', js: o === 'AND_THEN' ? `(${a.js}&&${b.js})` : o === 'OR_ELSE' ? `(${a.js}||${b.js})` : o === 'XOR' ? `(${a.js}!==${b.js})` : `!!(${a.js}${o === 'AND' ? '&' : '|'}${b.js})` };
    }
    const cmp = { '=': '===', '<>': '!==', '<': '<', '>': '>', '<=': '<=', '>=': '>=' }[o];
    if (cmp) {
      const ok = (isNum(a.T) && isNum(b.T)) || a.T === b.T || assignable(a.T, b.T) || assignable(b.T, a.T);
      if (!ok || (typeof a.T === 'object' && a.T.k !== 'enum')) this.err(e, `cannot compare ${tname(a.T)} with ${tname(b.T)}`);
      if (typeof a.T === 'object' && typeof b.T === 'object' && a.T !== b.T) this.err(e, 'these are two different enumerations');
      return { T: 'BOOL', js: `(${a.js}${cmp}${b.js})` };
    }
    if (a.T === 'TIME' && b.T === 'TIME' && '+-'.includes(o)) return { T: 'TIME', js: `(${a.js}${o}${b.js})` };
    if (!isNum(a.T) || !isNum(b.T)) this.err(e, `${o} cannot combine ${tname(a.T)} and ${tname(b.T)}`);
    const T = common(a.T, b.T); if (!T) this.err(e, `${tname(a.T)} and ${tname(b.T)} need an explicit conversion`);
    if (o === 'MOD') { if (!isInt(T)) this.err(e, 'MOD needs whole numbers'); return { T, js: `rt.mod(${a.js},${b.js})` }; }
    if (o === '/') return { T, js: `rt.${isInt(T) ? 'idiv' : 'div'}(${a.js},${b.js})` };
    return { T, js: `(${a.js}${o}${b.js})` };
  }
  _call(e, stmt) {
    // Function block instance
    if (e.f.k !== 'id' || this.cur.tab[e.f.name.toLowerCase()]) {
      const o = this._ex2(e.f, false, false); if (o.T.k !== 'fb') this.err(e, 'this cannot be called'); if (!stmt) this.err(e, 'a function block has no return value');
      const T = o.T, pre = [], post = [], given = new Set();
      for (const a of e.args) {
        if (!a.n) this.err(e, 'name every parameter of a function block');
        const k = a.n.toLowerCase(), f = T.std ? (T.std.in[a.n.toUpperCase()] ? { name: a.n.toUpperCase(), kind: 'VAR_INPUT', T: T.std.in[a.n.toUpperCase()] } : { name: a.n.toUpperCase(), kind: 'VAR_OUTPUT', T: T.std.out[a.n.toUpperCase()] }) : T.pou.tab[k];
        if (!f || !f.T) this.err(e, `${T.name} has no parameter ${a.n}`); given.add(k);
        if (a.out) { if (f.kind !== 'VAR_OUTPUT') this.err(e, `${a.n} is not an output`); const l = this._ex(a.e, true); if (!assignable(l.T, f.T)) this.err(e, `cannot assign ${tname(f.T)} to ${tname(l.T)}`); post.push(`${l.js}=${wrap(l.T, `${o.js}.${f.name}`)}`); continue; }
        if (f.kind === 'VAR_OUTPUT') this.err(e, `${a.n} is an output, use =>`);
        const x = this._ex(a.e); if (!assignable(f.T, x.T)) this.err(e, `parameter ${a.n}: cannot assign ${tname(x.T)} to ${tname(f.T)}`);
        this._range(e, f.T, a.e);
        const obj = typeof f.T === 'object' && f.T.k !== 'enum';
        if (f.kind === 'VAR_IN_OUT') { if (!obj) this.err(e, 'VAR_IN_OUT is supported for structures, arrays and blocks'); pre.push(`${o.js}.${f.name}=${x.js}`); }
        else pre.push(obj ? this._copy(f.T, `${o.js}.${f.name}`, x.js) : `${o.js}.${f.name}=${wrap(f.T, x.js)}`);
      }
      if (!T.std) for (const v of T.pou.vars) if (v.kind === 'VAR_IN_OUT' && !given.has(v.name.toLowerCase())) this.err(e, `${v.name} must be connected`);
      return { T: 'VOID', js: [...pre, T.std ? `STD.${T.name}.run(${o.js},rt.now)` : `F.${T.name}(${o.js})`, ...post].join(';\n') };
    }
    // Function
    const n = e.f.name, U = n.toUpperCase(), user = this.pous[n.toLowerCase()];
    if (user) {
      if (user.kind !== 'FUNCTION') this.err(e, `${user.name} needs an instance`);
      const ins = user.vars.filter((v) => v.kind === 'VAR_INPUT' || v.kind === 'VAR_IN_OUT'), got = {}, post = []; let pos = 0;
      for (const a of e.args) {
        const v = a.n ? user.tab[a.n.toLowerCase()] : ins[pos++]; if (!v) this.err(e, `${user.name} has no parameter ${a.n || pos}`);
        if (a.out) { if (v.kind !== 'VAR_OUTPUT') this.err(e, `${a.n} is not an output`); const l = this._ex(a.e, true); if (!assignable(l.T, v.T)) this.err(e, `cannot assign ${tname(v.T)} to ${tname(l.T)}`); post.push(`${l.js}=F.${user.name}.last.${v.name}`); continue; }
        const x = this._ex(a.e); if (!assignable(v.T, x.T)) this.err(e, `parameter ${v.name}: cannot assign ${tname(x.T)} to ${tname(v.T)}`); got[v.name] = isNum(v.T) ? wrap(v.T, x.js) : x.js;
      }
      const miss = ins.filter((v) => !(v.name in got)); if (miss.length) this.err(e, `${user.name} is missing ${miss.map((v) => v.name).join(', ')}`);
      const call = `F.${user.name}(${ins.map((v) => got[v.name]).join(',')})`;
      if (!post.length) return { T: user.retType, js: call };
      return { T: user.retType, js: `(rt.r=${call},${post.join(',')},rt.r)` };
    }
    const a = e.args.map((x) => { if (x.n) this.err(e, `${n} takes unnamed parameters`); return this._ex(x.e); }), nums = () => { if (!a.every((x) => isNum(x.T))) this.err(e, `${n} needs numbers`); };
    const count = (c) => { if (a.length !== c) this.err(e, `${n} needs ${c} parameter${c > 1 ? 's' : ''}`); };
    const J = a.map((x) => x.js);
    if (M1[U]) { count(1); nums(); return { T: a[0].T === 'REAL' ? 'REAL' : 'LREAL', js: `${M1[U]}(${J[0]})` }; }
    if (U === 'EXPT') { count(2); nums(); return { T: 'LREAL', js: `Math.pow(${J[0]},${J[1]})` }; }
    if (U === 'ABS') { count(1); nums(); return { T: a[0].T, js: `Math.abs(${J[0]})` }; }
    if (U === 'MIN' || U === 'MAX') { count(2); nums(); const T = common(a[0].T, a[1].T); if (!T) this.err(e, `${n} needs matching types`); return { T, js: `Math.${U.toLowerCase()}(${J})` }; }
    if (U === 'LIMIT') { count(3); nums(); const T = common(common(a[0].T, a[1].T) || 'LREAL', a[2].T); return { T, js: `Math.min(Math.max(${J[0]},${J[1]}),${J[2]})` }; }
    if (U === 'SEL') { count(3); if (a[0].T !== 'BOOL') this.err(e, 'SEL needs a BOOL first'); const T = common(a[1].T, a[2].T) || (a[1].T === a[2].T ? a[1].T : null); if (!T) this.err(e, 'SEL needs matching types'); return { T, js: `(${J[0]}?${J[2]}:${J[1]})` }; }
    if (U === 'TRUNC') { count(1); nums(); return { T: 'DINT', js: `Math.trunc(${J[0]})` }; }
    const m = /^(\w+)_TO_(\w+)$/.exec(U);
    if (m && ELEM.has(m[1]) && ELEM.has(m[2])) {
      count(1); if (a[0].T !== m[1] && !assignable(m[1], a[0].T)) this.err(e, `${n} was given ${tname(a[0].T)}`);
      const real = (t) => t === 'REAL' || t === 'LREAL';
      if (m[1] === 'BOOL') return { T: m[2], js: `(${J[0]}?1:0)` }; if (m[2] === 'BOOL') return { T: 'BOOL', js: `(${J[0]}!==0)` };
      if (m[2] === 'STRING') return { T: 'STRING', js: `String(${J[0]})` };
      if (real(m[1]) && !real(m[2])) return { T: m[2], js: m[2] === 'TIME' ? `Math.round(${J[0]})` : wrap(m[2], `rt.round(${J[0]})`) };
      return { T: m[2], js: m[2] === 'TIME' ? J[0] : wrap(m[2], J[0]) };
    }
    return this.err(e, `unknown function ${n}`);
  }
}
rt.round = (x) => Math.sign(x) * Math.round(Math.abs(x));   // IEC rounding: halves go away from zero

export { Parser, lex, STD_FB, tname };
