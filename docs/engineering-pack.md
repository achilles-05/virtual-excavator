# Engineering pack

Drawings and lists for the simulated 6 t excavator. The tables and drawings are generated from the PLC program and the machine model with `npm run docs`, so they always match the code.

| Document | What it is for |
| --- | --- |
| [Sizing](sizing.md) | How the pump, valves and cylinders were chosen, and what still needs checking |
| [Commissioning checklist](commissioning.md) | First start step by step, with the value to expect at each step |
| [Service guide](service-guide.md) | From alarm code to cause to first check, plus regular checks |
| [Test report](test-report.md) | What was measured, what failed on the way, and what the model leaves out |

## Machine data

<!-- generated:machine -->
| Item | Value |
| --- | --- |
| Class | 6 t excavator, own geometry, no real model copied |
| Length of boom, arm, bucket | 3.10 m, 1.60 m, 1.00 m |
| Weight of boom, arm, bucket | 340 kg, 170 kg, 130 kg |
| Bucket | 600 mm wide, 0.17 m³ |
| Bucket tip can reach | 5.6 m out at ground level, 3.6 m deep, 4.7 m high |
| Pump | 45 cm³ at 2000 rpm, 90 l/min, up to 230 bar in use |
| PLC task | every 10 ms, 57 signals to the machine and the screen |
<!-- /generated -->

## Hydraulic schematic

![Hydraulic schematic with parts list](schematic.svg)

How the oil gets to a cylinder:

1. The pump (1) makes the pressure of the heaviest load plus 20 bar, and no more. The PLC reads the cylinder pressures, works out the target and sets it through the ER72 solenoid.
2. A compensator (5) in each valve section keeps 10 bar across the spool (4). The spool opening alone then sets the cylinder speed, whatever the load.
3. Load-holding valves (6) at both cylinder ports shut off almost without leakage. They open only while the pilot oil valve (3) is on.

How the machine stops:

- The PLC closes all spools, switches the pilot oil off and drops the pump to 14 bar. Closed spools stop the oil, and closed load-holding valves stop it a second time.
- Port relief valves (7) at 250 bar protect the cylinders when the ground pushes back. The main relief valve (2) at 265 bar protects the pump line.

## Operating modes

![State diagram of the operating modes](state-diagram.svg)

The table shows what each event does in each mode. Every cell was tried on the running PLC program. A dash means the mode stays the same.

<!-- generated:modes -->
| Mode | Key on | Manual button | Auto Grade button | Reset button | Safety lever up | Alarm | Key off | E-stop pressed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Off** | Ready | - | - | - | - | - | - | E-stop |
| **Ready** | - | Manual | Auto Grade | - | - | Fault | Off | E-stop |
| **Manual** | - | - | Auto Grade | - | Ready | Fault | Off | E-stop |
| **Auto Grade** | - | Manual | - | - | Ready | Fault | Off | E-stop |
| **Fault** | - | - | - | Ready | - | - | Off | E-stop |
| **E-stop** | - | - | - | - | - | - | - | - |
<!-- /generated -->

The Fault row is for a fault that has been repaired. While the fault is still there, Reset brings the alarm straight back. The E-stop row is for a button that is still pressed. Once it is released, Reset leads to Ready.

## Control

| Function | How it works |
| --- | --- |
| Manual driving | The lever sets cylinder speed. 8% deadband, and a ramp for each cylinder so the arm does not jerk. |
| Position control | Feedforward plus PID on each cylinder. The feedforward opens the valve at once for the speed the target moves at. The PID corrects what is left, with a target that is 70 ms late to match the valve delay. |
| Flow sharing | If the cylinders ask for more oil than the pump has, all of them slow down by the same factor, so the bucket keeps its path. |
| Load sensing | Pump target is the heaviest load plus 20 bar, up fast (1500 bar/s) and down slowly (150 bar/s). |
| Soft end stops | The allowed speed falls to zero over the last centimetres of stroke and the cylinder stops 8 mm before the metal. |
| Auto Grade | Plans how far the bucket can follow the line, lifts, reaches out, lowers, then moves the tip along the line at up to 0.35 m/s. The PLC works out all three cylinder positions from the arm geometry every 10 ms. |

How each fault is found:

| Fault | What the PLC checks |
| --- | --- |
| Stuck valve | Measured speed differs from the commanded speed by more than 15 mm/s plus 35% for half a second. It is not counted when the load pulls the cylinder along, a relief valve is open, the cylinder is at its end, or the pump cannot feed it. |
| Leaking cylinder | All valves have been closed for a second, yet the cylinder creeps more than 1.8 mm plus 0.02 mm per bar within 15 s. If the creep stops once the load-holding valves shut, the PLC blames the valve instead. |
| Position sensor | Signal below 3.6 mA or above 20.8 mA for two cycles, or a jump of more than 8 mm in one cycle. |
| Worn pump | More than 40% of the pump flow is asked for and the pressure stays 8 bar below its target for 0.8 s. |
| Hot oil | Warning at 70 °C with speed cut to 60%, trip at 80 °C. |
| Lost link | The life counter from the machine side stands still for half a second. |

## I/O list

Positive valve commands extend the cylinder.

<!-- generated:io -->
| Signal | Type | Card | Meaning | Range |
| --- | --- | --- | --- | --- |
| `xEStopOk` | Input | Digital input | Emergency stop chain, normally closed | TRUE = not pressed |
| `xKeyOn` | Input | Digital input | Key switch | TRUE = on |
| `xPilotLever` | Input | Digital input | Safety lever at the seat, enables pilot oil | TRUE = enabled |
| `iJoyBoom` | Input | CAN bus | Boom lever | -1000 to 1000, plus = raise |
| `iJoyArm` | Input | CAN bus | Arm lever, also the Auto Grade lever | -1000 to 1000, plus = pull in |
| `iJoyBucket` | Input | CAN bus | Bucket lever | -1000 to 1000, plus = curl in |
| `rPosBoom_mA` | Input | Analogue input | Boom cylinder position | 4 to 20 mA = 0 to 915 mm |
| `rPosArm_mA` | Input | Analogue input | Arm cylinder position | 4 to 20 mA = 0 to 729 mm |
| `rPosBucket_mA` | Input | Analogue input | Bucket cylinder position | 4 to 20 mA = 0 to 580 mm |
| `rBoomA_mA` | Input | Analogue input | Boom pressure, piston side | 4 to 20 mA = 0 to 400 bar |
| `rBoomB_mA` | Input | Analogue input | Boom pressure, rod side | 4 to 20 mA = 0 to 400 bar |
| `rArmA_mA` | Input | Analogue input | Arm pressure, piston side | 4 to 20 mA = 0 to 400 bar |
| `rArmB_mA` | Input | Analogue input | Arm pressure, rod side | 4 to 20 mA = 0 to 400 bar |
| `rBucketA_mA` | Input | Analogue input | Bucket pressure, piston side | 4 to 20 mA = 0 to 400 bar |
| `rBucketB_mA` | Input | Analogue input | Bucket pressure, rod side | 4 to 20 mA = 0 to 400 bar |
| `rPump_mA` | Input | Analogue input | Pump pressure | 4 to 20 mA = 0 to 400 bar |
| `rOilTemp_mA` | Input | Analogue input | Oil temperature in the tank | 4 to 20 mA = -20 to 120 degC |
| `uiLifeIn` | Input | Life counter | Life counter from the I/O side | must keep changing |
| `rValveBoom` | Output | CAN bus | Boom valve spool command | -100 to 100 %, plus = extend |
| `rValveArm` | Output | CAN bus | Arm valve spool command | -100 to 100 %, plus = extend |
| `rValveBucket` | Output | CAN bus | Bucket valve spool command | -100 to 100 %, plus = extend |
| `rPumpSol_mA` | Output | Current output | Pump pressure solenoid, ER72 control | 50 to 600 mA = 14 to 250 bar |
| `xPilotValve` | Output | Digital output | Pilot oil valve, also opens the load-holding valves | TRUE = movement possible |
| `xBeacon` | Output | Digital output | Alarm beacon | TRUE = on |
| `uiLifeOut` | Output | Life counter | Life counter from the PLC | changes every cycle |
<!-- /generated -->
