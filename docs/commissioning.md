# Commissioning checklist

Work from top to bottom and stop at the first step that does not match. The values come from the design and the simulation. The list has not been used on a real machine, so the instructions of the part makers come first.

## 1. Before the first start, engine off

- [ ] Bucket on the ground, no pressure in the cylinders.
- [ ] Tank filled with ISO VG 46, filtered to ISO 4406 20/18/15 or better.
- [ ] Pump case filled with oil and bled. A pump that starts dry is damaged within seconds.
- [ ] Main relief valve set to 265 bar, port relief valves to 250 bar, settings sealed.
- [ ] Every wire checked against the [I/O list](engineering-pack.md#io-list).

## 2. Signals, PLC on, engine off

- [ ] `xEStopOk` is TRUE, and FALSE with the button pressed. It must also turn FALSE when the wire is pulled.
- [ ] Levers read 0 in the centre and 1000 at the end. Plus means the cylinder extends.
- [ ] Pressure sensors read 4 mA with no pressure.
- [ ] Oil temperature matches a hand-held thermometer within 3 °C.
- [ ] Pull each position plug in turn: alarm 301, 302 or 303. Pull one pressure plug: alarm 304.
- [ ] Disconnect the machine side: alarm 601 after half a second.

## 3. First start, safety lever up

- [ ] Engine turns the right way, no unusual noise, no leaks.
- [ ] Pump pressure settles at 14 bar.
- [ ] Mode is Ready. Pull every lever: nothing moves.

## 4. First movement

- [ ] Safety lever down, press Manual, raise the boom gently. The cylinder extends and `rPosBoom_mA` rises. If either goes the wrong way, stop and correct the wiring.
- [ ] Do the same for all three cylinders in both directions.
- [ ] Run each cylinder slowly over its full stroke five times to push the air out.
- [ ] Position sensors read 4 mA fully retracted and 20 mA fully extended.
- [ ] Open each spool slowly until the cylinder just starts to move. Expect 5 to 7% and enter the result as `VALVE_START`.
- [ ] Measure each cylinder at 50% spool. Expect about 83 mm/s for the boom, 86 mm/s for the arm and 115 mm/s for the bucket. If it is off by more than 5%, correct `lrFlowExt` or `lrFlowRet`.
- [ ] Raise the boom at a steady speed. Pump pressure is 20 bar above the boom pressure.

## 5. Safety functions

- [ ] Press the emergency stop while the boom moves. It stands within 0.6 s and stays stopped until the button is released and Reset is pressed.
- [ ] Lift the safety lever while the arm moves. It stops, and the mode is Ready.
- [ ] Try to select Manual with a lever pulled. The PLC refuses and asks to centre the levers.
- [ ] Hold each lever fully into both end stops. The cylinder slows down and stops about 8 mm before the end.
- [ ] Hold the full bucket up with all levers centred for 15 s. No cylinder creeps more than 2 mm.

## 6. Position control and Auto Grade

- [ ] Hold a "Go to" button until the arm stands. Each cylinder is within 5 mm of its target.
- [ ] If the arm swings, lower `lrKp` in steps of 1. If it lags behind, check `VALVE_START` first.
- [ ] Grade 0.3 m deep on level ground and check the floor with a laser level. It stays within 30 mm of the line.

## 7. Trial run and handover

- [ ] 30 minutes of normal work without an alarm, oil below 60 °C.
- [ ] Write down the case drain flow of the pump, the standby pressure and the speeds from step 4. The [service guide](service-guide.md) compares against them later.
- [ ] Save the PLC program with its final settings and hand it over with this list.
- [ ] Show the operator the emergency stop, the safety lever and how to read an alarm.

## Settings

All settings are in `plc/GVLs/GVL_Par.st`.

<!-- generated:gains -->
| Setting per cylinder | Boom | Arm | Bucket |
| --- | --- | --- | --- |
| `lrVmax` Speed limit, m/s | 0.18 | 0.17 | 0.24 |
| `lrAcc` Lever ramp, m/s² | 0.45 | 0.5 | 0.8 |
| `lrFlowExt` Valve flow extending, l/min | 90 | 54 | 48 |
| `lrFlowRet` Valve flow retracting, l/min | 46 | 27.5 | 24 |
| `lrKp` Position gain, 1/s | 6 | 6 | 6 |
| `lrKi` Integral gain, 1/s² | 12 | 12 | 12 |
| `lrKd` Derivative gain | 0.1 | 0.1 | 0.1 |
<!-- /generated -->

<!-- generated:settings -->
| Setting | Value | Meaning |
| --- | --- | --- |
| `TC` | 0.01 | Task cycle time [s], must match the task configuration |
| `VALVE_START` | 0.06 | Spool travel before oil flows, measured at commissioning |
| `VALVE_LAG` | 7 | Cycles between a command and the flow it causes |
| `JOY_DEAD` | 0.08 | Lever deadband |
| `END_ZONE` | 0.008 | Soft end stop distance from the end of stroke [m] |
| `END_GAIN` | 4.0 | Slows down over speed / gain metres [1/s] |
| `HOLD_IN` | 0.0005 | Target reached, valve closes [m] |
| `HOLD_OUT` | 0.0015 | Valve opens again [m] |
| `PUMP_FLOW` | 90.0 | 45 cm3 at 2000 rpm [l/min] |
| `PUMP_STANDBY` | 14.0 | [bar] |
| `PUMP_MAX` | 230.0 | Working limit, below the 250 bar rating [bar] |
| `PUMP_MARGIN` | 20.0 | Load-sensing margin above the heaviest load [bar] |
| `P_RELIEF` | 250.0 | Port relief valves, the rated pressure of the cylinders [bar] |
| `P_TRIP` | 270.0 | Cylinder overpressure, only possible if a relief valve fails [bar] |
| `T_WARN` | 70.0 | [degC] |
| `T_TRIP` | 80.0 | Limit of the M4-12 valve block [degC] |
| `T_DERATE` | 0.6 | Speed factor above the warning level |
| `POS_JUMP` | 0.008 | Position change per cycle that no cylinder can make [m] |
| `DRIFT_MAX` | 0.0018 | Movement with all valves closed, unloaded cylinder [m] |
| `DRIFT_PER_BAR` | 0.00002 | Added to it for every bar in the cylinder [m] |
| `GRADE_SPEED` | 0.35 | Tip speed at full lever [m/s] |
| `GRADE_ACC` | 0.30 | [m/s2] |
| `GRADE_ATTACK` | -1.95 | Bucket angle to the line [rad] |
| `GRADE_NEAR` | 2.1 | Closest reach to the machine [m] |
| `GRADE_FAR` | 5.6 | Farthest reach that is tried [m] |
| `GRADE_REF` | 4.0 | Reach at which the depth is defined [m] |
| `GRADE_CLEAR` | 0.35 | Clearance above ground while moving to the start [m] |
<!-- /generated -->
