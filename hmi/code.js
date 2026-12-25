// The PLC source with live values behind each variable, the way a PLC programming tool shows it when online.
const KEY = /^(FUNCTION_BLOCK|FUNCTION|PROGRAM|TYPE|STRUCT|VAR_GLOBAL|VAR_INPUT|VAR_OUTPUT|VAR_IN_OUT|VAR|CONSTANT|IF|THEN|ELSIF|ELSE|CASE|OF|FOR|TO|BY|DO|WHILE|REPEAT|UNTIL|RETURN|EXIT|CONTINUE|ARRAY|AND|OR|XOR|NOT|MOD|TRUE|FALSE|END_[A-Z_]+)$/;
const TYPES = /^(BOOL|INT|UINT|DINT|REAL|LREAL|TIME|TON|TOF|R_TRIG|F_TRIG|FB_\w+|ST_\w+|E_\w+)$/;
const WHAT = {
  'PRG_Main': 'the main program', 'FB_ModeControl': 'operating modes', 'FB_AxisControl': 'ramps, PID and feedforward', 'FB_GradePlanner': 'Auto Grade', 'FB_PumpControl': 'load sensing',
  'FB_AxisMonitor': 'finds stuck valves and leaks', 'FB_PumpMonitor': 'finds a worn pump and hot oil', 'FB_PoseMove': 'moves to a position', 'FB_MoveTo': 'one position ramp', 'FB_AnalogIn': 'checks one sensor',
  'F_ForwardKin': 'cylinders to bucket tip', 'F_InverseKin': 'bucket tip to cylinders', 'F_SpeedToSpool': 'speed to valve opening', 'F_CosRule': 'triangle angle', 'F_Atan2': 'vector angle',
  'GVL_IO': 'field signals', 'GVL_HMI': 'screen signals', 'GVL_Par': 'all settings', 'E_Mode': 'mode names', 'E_Grade': 'Auto Grade steps', 'ST_AxisPar': 'data of one cylinder',
};
const AXIS = { fbAxis: 1, fbAxisMon: 1, fbPos: 1, fbPresA: 1, fbPresB: 1, fbMove: 1 }, NAMES = ['boom', 'arm', 'bucket'];
const viewRt = { ix: (i, lo, hi) => Math.max(lo, Math.min(hi, i)) - lo };       // a loop counter may stand one past the end
const base = (f) => f.split('/').pop().replace('.st', '');

export class CodeView {
  constructor(host, src) {
    this.src = src; this.host = host; this.plc = src.plc || null;
    host.innerHTML = '<nav class="files" aria-label="PLC files"></nav><div class="code-main"><div class="code-head"><b></b><span></span><label hidden>Instance <select></select></label></div><div class="code" tabindex="0"></div></div>';
    this.nav = host.querySelector('.files'); this.box = host.querySelector('.code'); this.sel = host.querySelector('select');
    this.sel.onchange = () => this.bind();
    this.inst = this.plc ? this.instances() : {}; this.ready = this.load();
  }
  async load() {
    if (this.src.files) this.files = this.src.files;
    else { const p = await (await fetch('plc/project.json')).json(); this.files = await Promise.all(p.files.map(async (name) => ({ name, text: await (await fetch(`plc/${name}`)).text() }))); }
    const order = [...this.files].sort((a, b) => (base(b.name) === 'PRG_Main') - (base(a.name) === 'PRG_Main') || (b.name.startsWith('POUs') - a.name.startsWith('POUs')));
    for (const f of order) { const b = document.createElement('button'); b.type = 'button'; b.dataset.f = f.name; b.innerHTML = '<b></b><span></span>'; b.children[0].textContent = base(f.name); b.children[1].textContent = WHAT[base(f.name)] || ''; b.onclick = () => this.open(f.name); this.nav.append(b); }
    this.open('POUs/PRG_Main.st');
  }
  // Every place a function block is used, found by walking the variables of the main program
  instances() {
    const plc = this.plc, out = {}, main = plc.pous[plc.mainName.toLowerCase()];
    const walk = (T, get, label) => {
      if (T.k === 'array') for (let i = 0; i <= T.hi - T.lo; i++) walk(T.of, () => get()[i], AXIS[label.split('.').pop()] && T.hi === 3 ? `${label}[${i + 1}], ${NAMES[i]}` : `${label}[${T.lo + i}]`);
      else if (T.k === 'fb' && T.pou) { (out[T.pou.file] ||= []).push({ label, get }); for (const v of T.pou.vars) walk(v.T, () => get()[v.name], `${label.split(',')[0]}.${v.name}`); }
    };
    out[main.file] = [{ label: 'PRG_Main', get: () => plc.inst }]; for (const v of main.vars) walk(v.T, () => plc.inst[v.name], v.name);
    for (const p of Object.values(plc.pous)) if (p.kind === 'FUNCTION') out[p.file] = [{ label: 'last call', get: () => plc.F[p.name].last }];
    return out;
  }
  open(name) {
    const f = this.files.find((x) => x.name === name); if (!f) return; this.cur = name;
    for (const b of this.nav.children) b.setAttribute('aria-current', b.dataset.f === name);
    const n = base(name), list = this.inst[name] || []; this.host.querySelector('.code-head b').textContent = `${n}.st`; this.host.querySelector('.code-head span').textContent = WHAT[n] || '';
    this.sel.replaceChildren(...list.map((x, i) => new Option(x.label, i))); this.sel.parentElement.hidden = list.length < 2;
    this.render(f, this.plc && this.plc.refs[name] ? this.plc.refs[name] : []); this.bind();
  }
  render(f, refs) {
    const lines = f.text.split('\n'), marks = {}; this.refs = [];
    const seen = new Set();
    for (const r of refs) {
      if (r.js.startsWith('G.GVL_Par') || r.end.line !== r.line) continue; const id = `${r.line}|${r.js}`; if (seen.has(id)) continue; seen.add(id);
      (marks[r.line] ||= []).push({ col: r.end.col, i: this.refs.push(r) - 1 });
    }
    let last = -1; lines.forEach((l, i) => { if (/^END_VAR/.test(l)) last = i; }); if (f.name.startsWith('GVLs')) last = -1;
    let inC = false; const html = lines.map((l, li) => {
      const ms = (marks[li + 1] || []).sort((a, b) => a.col - b.col); let out = '', p = 0, m = 0;
      const re = inC ? /\*\)|$/g : /\(\*|'[^']*'|\{[^}]*\}|[A-Za-z_]\w*(?:#[\w.]+)?|\d[\w.#]*|./g, esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const put = (s, c) => { out += c ? `<span class="${c}">${esc(s)}</span>` : esc(s); p += s.length; while (m < ms.length && ms[m].col <= p) out += `<i class="val" data-i="${ms[m++].i}"></i>`; };
      while (p < l.length) {
        if (inC) { const e = l.indexOf('*)', p), s = e < 0 ? l.slice(p) : l.slice(p, e + 2); put(s, 'c'); if (e >= 0) inC = false; continue; }
        re.lastIndex = p; const t = (re.exec(l) || [''])[0]; if (!t) break;
        if (t === '(*') { const e = l.indexOf('*)', p), s = e < 0 ? l.slice(p) : l.slice(p, e + 2); if (e < 0) inC = true; put(s, 'c'); } else put(t, KEY.test(t) ? 'k' : TYPES.test(t) ? 't' : /^\d/.test(t) || t.includes('#') ? 'n' : t[0] === '{' ? 'c' : '');
      }
      return `<div class="l"><span class="no">${li + 1}</span>${out || ' '}</div>`;
    });
    this.box.innerHTML = last > 6 ? `<details><summary>Variables, ${last + 1} lines</summary>${html.slice(0, last + 1).join('')}</details>${html.slice(last + 1).join('')}` : html.join('');
    this.box.scrollTop = 0; this.vals = [...this.box.querySelectorAll('.val')].map((el) => ({ el, i: +el.dataset.i, s: null }));
  }
  bind() {
    const list = this.inst[this.cur]; this.get = null; if (!list || !this.refs.length) return; const inst = list[this.sel.value || 0];
    const make = new Function('self', 'G', 'rt', `return [${this.refs.map((r) => `()=>${r.js}`).join(',')}]`);
    let self = null, fns = null; this.get = (i) => { const now = inst.get(); if (!now) return undefined; if (now !== self) { self = now; fns = make(self, this.plc.G, viewRt); } try { return fns[i](); } catch { return undefined; } };
  }
  draw() {
    if (!this.get) return; const top = this.box.getBoundingClientRect(); if (!top.height) return;
    for (const v of this.vals) {
      if (v.el.offsetParent === null) continue; const y = v.el.offsetTop - this.box.scrollTop; if (y < -30 || y > top.height + 30) continue;
      const r = this.refs[v.i], x = this.get(v.i), s = format(x, r.T); if (s !== v.s) { v.s = s; v.el.textContent = s; v.el.className = `val${x === true ? ' on' : ''}`; }
    }
  }
}
function format(x, T) {
  if (x === undefined || x === null) return '?'; if (T.k === 'enum') { const e = T.vals.find((q) => q[1] === x); return e ? e[0] : String(x); }
  if (typeof x === 'boolean') return x ? 'TRUE' : 'FALSE'; if (T === 'TIME') return `${x} ms`;
  if (T === 'REAL' || T === 'LREAL') { const a = Math.abs(x); return a === 0 ? '0.0' : a >= 1000 ? x.toFixed(0) : a >= 10 ? x.toFixed(1) : a >= 0.01 ? x.toFixed(3) : a < 1e-6 ? '0.0' : x.toFixed(5); }
  return String(x);
}
