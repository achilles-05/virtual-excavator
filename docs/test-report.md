# Test report

Every number on this page was measured by `npm run report`, which runs the PLC program of the demo against the machine model. It is a simulation: nothing here was measured on a real excavator or on a hardware PLC.

## Results against the targets

| Target | Measured | Result |
| --- | --- | --- |
| Bucket tip within ±30 mm of the line | 13.7 mm at worst in 98 passes, 0 to 0.8 m deep, slopes from -12° to 12° | **Pass** |
| Cylinder position error under 5 mm at rest | 0.98 mm at worst, 0.39 mm typical, 180 readings | **Pass** |
| All 5 faults detected | 29 of 29 test cases named correctly and brought to the safe state | **Pass** |
| No false alarms in 30 minutes of normal running | 0 false alarms in 6 hours, 12 different runs of 30 minutes | **Pass** |
| Emergency stop closes all valves within one PLC cycle | Same 10 ms cycle in 24 of 24 stops | **Pass** |
| Speeds and pressures within 5% of hand calculations | 2.2% at worst in 12 comparisons | **Pass** |

Two situations can stay hidden from the PLC. They are listed under [Known gaps](#known-gaps).

## Hand calculations

The hand values use the data in the model: valve flow at full opening, dead zone, piston areas, masses and oil stiffness. Holding pressures come from the change in potential energy per metre of stroke. The natural frequency comes from a separate mass and stiffness matrix.

| Quantity | By hand | Simulated | Difference |
| --- | --- | --- | --- |
| Boom cylinder extending, spool at 50 % | 84.1 mm/s | 82.7 mm/s | 1.6% |
| Boom cylinder retracting, spool at 50 % | 84.3 mm/s | 82.4 mm/s | 2.2% |
| Arm cylinder extending, spool at 50 % | 87.8 mm/s | 86.3 mm/s | 1.7% |
| Arm cylinder retracting, spool at 50 % | 87.7 mm/s | 85.9 mm/s | 2.0% |
| Bucket cylinder extending, spool at 50 % | 115.8 mm/s | 113.7 mm/s | 1.8% |
| Bucket cylinder retracting, spool at 50 % | 118.2 mm/s | 115.9 mm/s | 2.0% |
| Boom pressure holding the stretched arm, piston side | 44.4 bar | 44.4 bar | 0.0% |
| Arm pressure holding the stretched arm, rod side | 80.5 bar | 80.5 bar | 0.0% |
| Bucket pressure holding the stretched arm, rod side | 58.6 bar | 58.6 bar | 0.0% |
| Pump pressure while raising the boom | 66.7 bar | 66.6 bar | 0.1% |
| Oil reaching the cylinders, pump at full stroke | 89.2 l/min | 88.9 l/min | 0.3% |
| Lowest natural frequency of the arm on its oil | 6.8 Hz | 6.8 Hz | 0.1% |

The cylinder speeds are about 2% low because the spool stops slightly short of its command (hysteresis), which the hand calculation leaves out.

Three more checks on the model:

- Half the time step moves the cylinders by at most 0.09 mm, so the 0.5 ms step is small enough.
- Energy of the moving arm matches the work done by the cylinders within 0.02%.
- The arm geometry in the PLC and in the machine model agree within 0.001 mm over 756 positions.

## Auto Grade

Largest distance of the bucket tip from the line in mm, at full lever:

| Depth | -12° | -8° | -4° | 0° | 4° | 8° | 12° |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 m | 4.0 | 4.6 | 4.8 | 4.4 | 4.5 | 3.8 | 6.2 |
| 0.1 m | 4.0 | 4.2 | 4.4 | 3.9 | 4.0 | 5.0 | 4.8 |
| 0.2 m | 5.4 | 6.5 | 4.5 | 4.3 | 5.2 | 5.5 | 6.8 |
| 0.3 m | 5.9 | 5.7 | 6.7 | 5.6 | 5.8 | 7.0 | 6.5 |
| 0.45 m | 11.7 | 9.4 | 7.7 | 11.4 | 8.6 | 8.0 | 6.2 |
| 0.6 m | 8.3 | 9.5 | 8.9 | 8.8 | 9.0 | 10.3 | 8.5 |
| 0.8 m | 9.6 | 10.4 | 10.1 | 10.4 | 12.2 | 11.5 | 9.1 |

At one third lever the worst pass was 13.7 mm. The average (RMS) error over all passes was 1.7 mm. The passes were 2.0 to 2.4 m long.

![Distance of the bucket tip from the line during the worst pass](tip-error.svg)

The largest error comes in the first moment, while the arm gets moving. After that the tip stays much closer to the line.

The small, regular weave comes from valve hysteresis: the spool stops slightly short of its command, and the integral part of the controller keeps correcting it. With hysteresis switched off in the model, the error after the start drops from 1.6 to 0.3 mm (RMS).

## Faults

Each fault was caused in manual driving and again in the middle of an Auto Grade pass.

| Fault | Found, driving | Time to alarm | Found, Auto Grade | Time to alarm |
| --- | --- | --- | --- | --- |
| Stuck valve | 6 of 6 | 0.61 to 0.66 s | 3 of 3 | 1.30 to 2.26 s |
| Leaking cylinder | 6 of 6 | 0.58 to 3.12 s | 3 of 3 | 8.57 to 13.25 s |
| Position sensor, broken wire | 6 of 6 | 0.02 s | 3 of 3 | 0.02 s |
| Position sensor, sudden jump | 6 of 6 | 0.01 s | 3 of 3 | 0.01 s |
| Worn pump | 4 of 4 | 1.03 to 1.37 s | 1 of 1 | 0.83 s |
| Hot oil | 1 of 1 | 30.41 s | 1 of 1 | 30.13 s |

- A leak is only measured while all valves are closed, so in Auto Grade it is found after the lever is let go.
- Hot oil runs in time-lapse, 20 times faster than real life. The warning came after 22 s, the trip after 30 s, and the machine could be reset once the oil had cooled.
- 96 more leak tests in many arm positions: 92 found, slowest 11 s, none given the wrong name. The 4 that were missed are explained under [Known gaps](#known-gaps).

## Stopping and interlocks

| Check | Result |
| --- | --- |
| Emergency stop at full speed | Standstill after 0.58 s at most, cylinders travel 4.4 mm at most |
| After an emergency stop | Stays stopped until the button is released and Reset is pressed |
| Levers pulled without pressing Manual | Arm moves 0.00 mm |
| Lever already pulled when a mode is selected | Refused, the screen asks to centre the levers |
| Safety lever up | No mode can start, a running movement stops in the same cycle |
| Full lever into both ends of all three cylinders | Soft stop ends 8.0 mm before the metal |
| All three levers at full | Pump can feed 45% of the demand, the cylinders keep 46, 47, 46% of their speed |

## Long runs

A random operator drives, digs, grades, parks and pauses for 30 minutes per run. The last three columns show how close healthy running came to raising each alarm.

| Seed | Minutes | Alarms | Distance travelled by the cylinders | Hottest oil | Creep, share of limit | Stuck valve timer, limit 500 ms | Worn pump timer, limit 800 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 701 | 30.1 | none | 150 m | 52 °C | 14% | 150 ms | 30 ms |
| 702 | 30.1 | none | 152 m | 52 °C | 25% | 180 ms | 40 ms |
| 703 | 30.1 | none | 150 m | 52 °C | 20% | 150 ms | 40 ms |
| 704 | 30.1 | none | 176 m | 53 °C | 35% | 140 ms | 40 ms |
| 705 | 30.2 | none | 182 m | 53 °C | 21% | 120 ms | 50 ms |
| 706 | 30.3 | none | 186 m | 52 °C | 17% | 190 ms | 30 ms |
| 707 | 30.2 | none | 178 m | 52 °C | 27% | 130 ms | 20 ms |
| 708 | 30.5 | none | 149 m | 53 °C | 27% | 130 ms | 20 ms |
| 709 | 30.2 | none | 173 m | 52 °C | 18% | 150 ms | 20 ms |
| 710 | 30.3 | none | 174 m | 52 °C | 16% | 130 ms | 20 ms |
| 711 | 30.3 | none | 180 m | 53 °C | 14% | 160 ms | 30 ms |
| 712 | 30.1 | none | 162 m | 53 °C | 19% | 130 ms | 30 ms |

## OPC UA link

The machine model and a simulated PLC ran as two programs on one laptop and exchanged 57 signals every cycle over OPC UA. No hardware PLC was involved. If an exchange takes longer than a cycle, the model waits for it. The PLC trips only when nothing arrives for half a second.

| Check | Result |
| --- | --- |
| Time for one exchange | 3.1 ms typical, 99% below 16.4 ms, longest 52.7 ms |
| Cycle time, target 10 ms | 10.0 ms typical, longest 52.8 ms |
| Auto Grade over the link, 0.3 m deep, 0° slope | 8.0 mm at worst |
| Auto Grade over the link, 0.5 m deep, -6° slope | 10.7 mm at worst |
| Emergency stop, button to closed valves | 20.3 ms |
| Sensor wire cut, fault to alarm | 58.1 ms |
| Link cut while the boom moves | Alarm 601 after 513 ms, valves closed |

## What failed on the way

| Problem | Cause | Change |
| --- | --- | --- |
| False overpressure alarm while digging | The ground pushed a blocked cylinder above the trip level | Port relief valves at 250 bar added, trip level set above them at 270 bar |
| False "valve stuck" alarm on the bucket | The load pulled the cylinder along faster than the valve fed it | The PLC now checks the pressure on the driven side before it blames the valve |
| The same false alarm with the lever centred, in 1 of 6 runs | The ground pulled the bucket cylinder 14 mm although its valve was closed | The same pressure check now covers closed valves too |
| False "worn pump" alarm at the start of a quick move | A healthy pump also trails a sudden pressure rise | The PLC compares with a slightly delayed target |
| Healthy creep came close to the leak limit | Normal valve leakage grows with pressure, the limit did not | The limit now grows with the pressure in the cylinder |
| Auto Grade became unstable with a position gain above 12 | Valve delay and the springiness of the oil | Gain set to 6, and the target reaches the PID 70 ms late to match the valve delay |

## Known gaps

- **Leak in an unloaded cylinder.** 4 of 96 leak tests were missed. In each of them the cylinder carried almost no load (at most 9.9 bar), so it crept less than the limit. The leak shows as soon as the arm moves to a loaded position.
- **Valve stuck open with the lever released.** In 5 of 6 tests the alarm came within 1.5 s (once as a creep alarm, which the PLC corrected to a valve fault 5 s later). In the other one the pump had already dropped to standby pressure, the cylinder stopped by itself and nothing looked wrong. The alarm then came 1.8 s after another lever was moved. A position sensor on the spool would close this gap.

## What the model leaves out

- Valve response, oil stiffness, friction and leakage are typical values, not measurements from a real machine.
- Oil viscosity does not change with temperature.
- The pressure compensators in the valves react instantly.
- The machine stands still: it cannot tip, slide or sink in.
- Only the bucket tip touches the soil, and soil beyond a full bucket disappears.
- A chamber that is pulled empty stays at zero pressure. Real cavitation is not modelled.
- The PLC program was run by the interpreter in this project and has not been compiled in a PLC tool.
