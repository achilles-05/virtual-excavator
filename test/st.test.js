// Checks the Structured Text runner itself: valid programs behave like a PLC, unsafe ones are refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Plc } from '../sim/st.js';

const LIB = [
  { name: 'E_M.st', text: 'TYPE E_M : (A := 0, B := 5, C) INT; END_TYPE TYPE E_N : (X, Y) INT; END_TYPE' },
  { name: 'ST_P.st', text: 'TYPE ST_P : STRUCT a : LREAL := 2.5; n : INT; END_STRUCT END_TYPE' },
  { name: 'GVL.st', text: 'VAR_GLOBAL CONSTANT K : INT := 3; P : ARRAY[1..2] OF ST_P := [(a := 1.0, n := 4), (n := 7)]; END_VAR' },
  { name: 'F_Add.st', text: 'FUNCTION F_Add : LREAL VAR_INPUT x, y : LREAL; END_VAR VAR_OUTPUT d : LREAL; END_VAR F_Add := x + y; d := x - y; END_FUNCTION' },
  { name: 'FB_C.st', text: 'FUNCTION_BLOCK FB_C VAR_INPUT i : INT; END_VAR VAR_OUTPUT q : INT; END_VAR VAR n : INT; END_VAR n := n + i; q := n; END_FUNCTION_BLOCK' },
];
const VARS = 'a, i : INT; b : LREAL; c : REAL; e : E_M; f, f2 : FB_C; s, s2 : ST_P; arr : ARRAY[1..GVL.K] OF INT; t : TON; r : BOOL; tr : R_TRIG;';
const run = (body, cycles = 1) => {
  const p = new Plc([...LIB, { name: 'PRG_Main.st', text: `PROGRAM PRG_Main VAR ${VARS} END_VAR ${body} END_PROGRAM` }]);
  for (let k = 0; k < cycles; k++) p.cycle();
  return p.inst;
};
const bad = (body, msg, cycles) => assert.throws(() => run(body, cycles), msg);

test('arithmetic follows PLC rules', () => {
  assert.equal(run('a := 7 / 2;').a, 3);
  assert.equal(run('a := -7 / 2;').a, -3);
  assert.equal(run('b := 7 / 2.0;').b, 3.5);
  assert.equal(run('a := 32767; a := a + 1;').a, -32768);
  assert.equal(run('c := 0.1;').c, Math.fround(0.1));
  assert.equal(run('b := 2 + 3 * EXPT(4, 2);').b, 50);
  assert.equal(run('a := LREAL_TO_INT(2.5); i := LREAL_TO_INT(-2.5);').i, -3);
  assert.equal(run('b := LIMIT(0, 12.5, 10);').b, 10);
  assert.equal(run('r := NOT (1 > 2) AND TRUE XOR FALSE;').r, true);
});

test('functions, blocks, structures and arrays', () => {
  const x = run('f(i := 2, q => a); f2(i := 1); b := F_Add(3, 1, d => s.a); arr[2] := GVL.P[2].n; s.n := f2.q; s2 := s; s.n := 99;', 3);
  assert.deepEqual([x.a, x.b, x.s.a, x.arr[1], x.s2.n], [6, 4, 2, 7, 3]);
  assert.equal(x.s2.n, 3, 'a structure is copied, not shared');
});

test('control flow, enumerations and timers', () => {
  assert.equal(run('FOR i := 1 TO 3 DO IF i = 2 THEN CONTINUE; END_IF; a := a + i; END_FOR;').a, 4);
  assert.equal(run('e := E_M.C; CASE e OF E_M.A: a := 1; E_M.B, E_M.C: a := 2; ELSE a := 3; END_CASE;').a, 2);
  assert.equal(run('i := 4; CASE i OF 1..3: a := 1; 4: a := 2; END_CASE;').a, 2);
  const timer = 't(IN := TRUE, PT := T#50ms); r := t.Q;';
  assert.equal(run(timer, 5).r, false);
  assert.equal(run(timer, 6).r, true);
  assert.equal(run('tr(CLK := TRUE); IF tr.Q THEN a := a + 1; END_IF;', 4).a, 1);
});

test('mistakes are refused before the program runs', () => {
  bad('a := 1.5;', /cannot assign/);
  bad('a := b;', /cannot assign LREAL to INT/);
  bad('c := b;', /cannot assign LREAL to REAL/);
  bad('GVL.K := 4;', /constant/);
  bad('zz := 1;', /not declared/);
  bad('a := 40000;', /does not fit/);
  bad('e := 3;', /cannot assign/);
  bad('IF a THEN END_IF;', /expected BOOL/);
  bad('f.q := 1;', /is an output/);
  bad('f(z := 1);', /no parameter/);
  bad('b := F_Add(1);', /missing y/);
  bad('r := e = E_N.X;', /cannot compare/);
  bad('a := a + 1 b := 2;', /expected ";"/);
  bad('CASE a OF 1: ; 1: ; END_CASE;', /used twice/);
});

test('run-time faults stop the PLC with a reason', () => {
  bad('i := 4; arr[i] := 1;', /array index 4/);
  bad('b := 1 / b;', /division by zero/);
  bad('b := SQRT(-2.0);', /SQRT/);
  bad('b := ACOS(1.01);', /ACOS/);
});
