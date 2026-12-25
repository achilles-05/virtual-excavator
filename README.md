# Virtual Excavator Control System

Simulated hydraulic excavator controlled by an IEC 61131-3 Structured Text program, with a browser demo where anyone can drive it, break it and watch the controller respond.

**[Open the live demo](https://achilles-05.github.io/virtual-excavator/)** (runs in the browser, nothing to install)

![Auto Grade cuts a straight line, then a valve sticks and the PLC stops the machine](docs/demo.gif)

## What you can do with it

- **Drive** the boom, arm and bucket with levers or the keyboard.
- **Auto Grade:** set a depth and a slope, and the PLC moves all three cylinders to keep the bucket tip on a straight line.
- **Break something:** stick a valve, wear out a seal, cut a sensor wire, wear out the pump or block the oil cooler. The PLC finds the fault, stops the machine and tells you what to check first.
- **Look inside:** live hydraulic schematic, trends, the PLC code with its current values, and every signal in mA.

## How it works

```
levers -> PLC program -> valve and pump commands -> oil flow -> cylinders move -> sensors -> PLC program
```

| Part | What it does | Where |
| --- | --- | --- |
| Machine model | Load-sensing pump, proportional valves, three cylinders with compressible oil, friction and leakage, three moving links, soil, sensors with noise. Runs at 0.5 ms steps. | `sim/` |
| PLC program | Operating modes, interlocks, ramps, PID with feedforward, flow sharing, Auto Grade and fault detection, in a 10 ms task | `plc/` |
| Structured Text runner | Reads and type-checks the PLC source and turns it into JavaScript, so the browser runs the PLC program itself, not a copy of it | `sim/st.js` |
| Operator screen | Machine, gauges, schematic, trends, alarms, live code | `index.html`, `hmi/` |
| OPC UA link | Optional. Runs the machine and a simulated PLC as two programs that swap 57 signals every 10 ms | `bridge/` |

Good places to start reading: [`PRG_Main.st`](plc/POUs/PRG_Main.st), [`FB_GradePlanner.st`](plc/POUs/FB_GradePlanner.st), [`FB_AxisMonitor.st`](plc/POUs/FB_AxisMonitor.st) and [`machine.js`](sim/machine.js).

## Results

Measured in simulation, details in the [test report](docs/test-report.md).

<!-- results -->
| Target | Measured | Result |
| --- | --- | --- |
| Bucket tip within ±30 mm of the line | 13.7 mm at worst in 98 passes, 0 to 0.8 m deep, slopes from -12° to 12° | **Pass** |
| Cylinder position error under 5 mm at rest | 0.98 mm at worst, 0.39 mm typical, 180 readings | **Pass** |
| All 5 faults detected | 29 of 29 test cases named correctly and brought to the safe state | **Pass** |
| No false alarms in 30 minutes of normal running | 0 false alarms in 6 hours, 12 different runs of 30 minutes | **Pass** |
| Emergency stop closes all valves within one PLC cycle | Same 10 ms cycle in 24 of 24 stops | **Pass** |
| Speeds and pressures within 5% of hand calculations | 2.2% at worst in 12 comparisons | **Pass** |
<!-- /results -->

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer (tested with 24). The demo itself has no dependencies and no build step.

```
npm start          opens the demo at http://localhost:8080
npm test           runs all tests, under a minute
npm run report     measures everything again and writes the test report
npm run docs       rebuilds the drawings and tables from the code
```

The OPC UA link needs one package, installed only for that folder:

```
cd bridge
npm install
npm start          then open http://localhost:8081/?live
```

## Engineering pack

All documents are also easy to read [on the website](https://achilles-05.github.io/virtual-excavator/docs.html).

- [Hydraulic schematic, state diagram and I/O list](docs/engineering-pack.md)
- [Sizing of pump, valves and cylinders](docs/sizing.md)
- [Commissioning checklist](docs/commissioning.md)
- [Service guide](docs/service-guide.md)
- [Test report](docs/test-report.md)

## Limits

This is a simulation. Nothing was measured on a real excavator or on a hardware PLC. The PLC program was written with ctrlX PLC Engineering in mind, but so far only the interpreter in this project has run it. The test report lists what the model leaves out and the two faults the PLC can miss.

Independent project, not affiliated with Bosch Rexroth. [MIT license](LICENSE).
