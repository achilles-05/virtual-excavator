// Test bench: connects the PLC program to the machine model, one PLC cycle at a time.
// joystick -> PLC -> valve command -> oil flow -> cylinder moves -> sensor reading -> PLC

import { Plc } from './st.js';
import { Machine, START_POSE } from './machine.js';

export const NAMES = ['Boom', 'Arm', 'Bucket'];

export function newOperator() {
  return {
    estop: false, key: true, pilot: true, joy: [0, 0, 0],      // plus = cylinder extends
    manual: false, auto: false, reset: false, poseRun: false,
    pose: START_POSE.slice(), depth: 0.30, slope: 0,
  };
}

// Copies between the machine model and the PLC variables. The OPC UA bridge uses the same two functions.
export function writeInputs(io, sens, op, life) {
  io.xEStopOk = !op.estop; io.xKeyOn = op.key; io.xPilotLever = op.pilot;
  NAMES.forEach((n, i) => {
    io[`iJoy${n}`] = Math.round(Math.max(-1, Math.min(1, op.joy[i])) * 1000);
    io[`rPos${n}_mA`] = Math.fround(sens.pos[i]);
    io[`r${n}A_mA`] = Math.fround(sens.pA[i]);
    io[`r${n}B_mA`] = Math.fround(sens.pB[i]);
  });
  io.rPump_mA = Math.fround(sens.pump); io.rOilTemp_mA = Math.fround(sens.temp);
  io.uiLifeIn = life & 0xffff;
}
export function writeCommands(h, op) {
  h.xManual = op.manual; h.xAuto = op.auto; h.xReset = op.reset; h.xPoseRun = op.poseRun;
  h.rPoseBoom = Math.fround(op.pose[0]); h.rPoseArm = Math.fround(op.pose[1]); h.rPoseBucket = Math.fround(op.pose[2]);
  h.rGradeDepth = Math.fround(op.depth); h.rGradeSlope = Math.fround(op.slope);
}
export function readOutputs(io, u) {
  u.y[0] = io.rValveBoom / 100; u.y[1] = io.rValveArm / 100; u.y[2] = io.rValveBucket / 100;
  u.pumpBar = 14 + (io.rPumpSol_mA - 50) / 550 * 236;          // ER72 characteristic
  u.pilot = io.xPilotValve;
}

export class Rig {
  constructor(files, opts = {}) {
    this.files = files; this.opts = opts;
    this.machine = new Machine(opts);
    this.op = newOperator();
    this.boot();
  }
  boot() {
    this.plc = new Plc(this.files, { cycle: 10 });
    this.io = this.plc.G.GVL_IO; this.hmi = this.plc.G.GVL_HMI; this.par = this.plc.G.GVL_Par;
    this.u = { y: [0, 0, 0], pumpBar: 14, pilot: false }; this.life = 0;
  }
  get t() { return this.machine.t; }
  cycle() {
    writeInputs(this.io, this.machine.sensors(), this.op, ++this.life);
    writeCommands(this.hmi, this.op);
    this.plc.cycle();
    readOutputs(this.io, this.u);
    this.machine.step(this.u, 0.01);
  }
  run(seconds, each) { const n = Math.round(seconds * 100); for (let i = 0; i < n; i++) { this.cycle(); if (each && each(this) === false) return false; } return true; }
  press(name) { this.op[name] = true; this.run(0.03); this.op[name] = false; this.run(0.02); }
}
