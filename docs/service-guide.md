# Service guide

For the technician who gets the call. It was written for the simulated machine and has not been used on a real one.

## Before you touch anything

1. Lower the bucket to the ground. If the arm cannot be lowered, support it so it cannot fall.
2. Engine off, key off, take the key with you.
3. **The cylinders stay under pressure with the engine off**, because the load-holding valves lock the oil in. Release the pressure in the section and check with a gauge that it reads zero before you open a line.
4. Let the oil cool below 50 °C.

## Reading an alarm

The screen shows the first alarm and keeps it, because later ones are often only a result of it. Each alarm says what the PLC saw, the likely cause and the first thing to check. After the repair, press Reset. If the fault is still there, the alarm comes straight back.

One alarm can change by itself: a creeping cylinder (201 to 203) becomes a valve fault (101 to 103) if the creep stops within 5 s of the trip. The oil was then leaking through the valve, not the cylinder.

## Alarm list

<!-- generated:alarms -->
### 101, 102, 103: One valve does not follow its command

The last digit names the cylinder: 1 boom, 2 arm, 3 bucket.

|  |  |
| --- | --- |
| **What the PLC saw** | For half a second that cylinder did not move the way its valve was told to. |
| **Likely cause** | The spool is stuck (dirt or a broken spring), or the valve gets no pilot oil or no signal. |
| **First check** | Work that spool with its hand lever. If the cylinder moves, the spool is free: check pilot oil, plug and CAN line. If it does not, lower the arm, release the pressure, then clean or replace the spool. |
| **Machine now** | All valves closed, load-holding valves closed, pump at 14 bar standby. |

### 201, 202, 203: One cylinder creeps with its valve closed

The last digit names the cylinder: 1 boom, 2 arm, 3 bucket.

|  |  |
| --- | --- |
| **What the PLC saw** | All valves were closed, yet that cylinder crept further than a healthy valve would let it. |
| **Likely cause** | Worn piston or rod seal. If the creep stops once the load-holding valves shut, the oil went through the valve and the PLC changes this alarm to a valve fault. |
| **First check** | Lower the bucket to the ground first, because closed valves cannot hold a leaking cylinder. Then look for oil on the rod. If the rod is dry, run the cylinder to its end stop, open the return hose and see whether oil keeps coming. |
| **Machine now** | All valves closed and pump at standby, but the cylinder still sinks slowly. Keep clear and lower it to the ground. |

### 301, 302, 303: One position sensor cannot be trusted

The last digit names the cylinder: 1 boom, 2 arm, 3 bucket.

|  |  |
| --- | --- |
| **What the PLC saw** | The signal left the 4 to 20 mA range, or jumped faster than any cylinder can move. |
| **Likely cause** | Broken wire, loose plug or a failed sensor. |
| **First check** | Open the Signals page and move the plug at that cylinder. If the mA value flickers, the plug or cable is bad. If it stays at 0 mA, check for 24 V at the plug, then replace the sensor. |
| **Machine now** | All valves closed, load-holding valves closed, pump at 14 bar standby. |

### 304: A pressure or temperature sensor failed

|  |  |
| --- | --- |
| **What the PLC saw** | One of the pressure or temperature signals left the 4 to 20 mA range. |
| **Likely cause** | Broken wire, loose plug or a failed sensor. |
| **First check** | Open the Signals page, find the signal below 3.6 mA, and check its plug and 24 V supply. |
| **Machine now** | All valves closed, load-holding valves closed, pump at 14 bar standby. |

### 401: Pump cannot hold its pressure

|  |  |
| --- | --- |
| **What the PLC saw** | The flow asked for was within the pump rating, but the pressure stayed more than 8 bar below its target for 0.8 s. |
| **Likely cause** | Worn pump with too much internal leakage. Low engine speed or a blocked suction line looks the same. |
| **First check** | Check engine speed and oil level first. Then measure the flow in the pump case drain line and compare it with the value from commissioning. |
| **Machine now** | All valves closed, load-holding valves closed, pump at 14 bar standby. |

### 402: Cylinder pressure above 270 bar

|  |  |
| --- | --- |
| **What the PLC saw** | A cylinder pressure stayed above 270 bar for 0.1 s, although the port relief valves open at 250 bar. |
| **Likely cause** | A port relief valve is stuck shut or set too high. |
| **First check** | Connect a test gauge to that section and check the setting of its relief valve. |
| **Machine now** | All valves closed, load-holding valves closed, pump at 14 bar standby. |

### 500: Oil is hot, speed reduced to 60 %

|  |  |
| --- | --- |
| **What the PLC saw** | Oil temperature is above 70 °C. |
| **Likely cause** | Cooler blocked, cooler fan stopped, or long heavy work on a hot day. |
| **First check** | Let the machine run without load and look at the cooler. |
| **Machine now** | Work can continue at 60 % speed. At 80 °C the PLC stops the machine. |

### 501: Oil temperature above 80 °C

|  |  |
| --- | --- |
| **What the PLC saw** | The temperature passed the 70 °C warning and kept climbing to the 80 °C limit of the valve block. |
| **Likely cause** | Cooler blocked or its fan stopped. A relief valve that never closes also heats the oil. |
| **First check** | Clean the cooler fins and see whether the fan turns. Do not restart before the oil is below 70 °C. |
| **Machine now** | All valves closed, load-holding valves closed, pump at 14 bar standby. |

### 601: Signals from the machine stopped

|  |  |
| --- | --- |
| **What the PLC saw** | The life counter from the machine side did not change for half a second. |
| **Likely cause** | The network link between the PLC and the machine is down. |
| **First check** | Check the network cable and the OPC UA connection. The life counter on the Signals page must keep counting. |
| **Machine now** | All valves closed, load-holding valves closed, pump at 14 bar standby. |
<!-- /generated -->

## Two faults the PLC can miss

- **A leaking cylinder without load.** Below about 10 bar the leak hardly moves the cylinder. If an operator reports creeping without an alarm, hold the full bucket up with the arm stretched out for 15 s.
- **A valve stuck open with the lever released.** If the pump has already dropped to 14 bar, the cylinder stops by itself. The alarm comes when the next lever is moved. If a cylinder ran on after the lever was let go, check that valve.

## Regular checks

These are starting values. The makers' manuals decide.

| When | Check | Good |
| --- | --- | --- |
| Daily | Oil level, leaks, hoses, cooler fins | Clean and dry |
| Daily | Emergency stop and safety lever | Movement stops, Reset needed after the emergency stop |
| Every 250 hours | Creep test: full bucket up, levers centred, 15 s | Less than 2 mm on each cylinder |
| Every 250 hours | Pump pressure with all levers centred | 14 bar |
| Every 500 hours | Oil sample | ISO 4406 20/18/15 or better |
| Every 1000 hours | Case drain flow of the pump at 200 bar | Close to the value from commissioning |
| Yearly | Port relief valves and main relief valve | 250 bar and 265 bar |

## After a repair

| Part changed | Check before handing back |
| --- | --- |
| Position sensor | 4 mA retracted, 20 mA extended, then a "Go to" move: within 5 mm |
| Valve section | Start of movement (`VALVE_START`) and speed at 50% spool, step 4 of the [commissioning checklist](commissioning.md#4-first-movement) |
| Cylinder or seal | Bleed over five slow strokes, then the creep test |
| Pump | Case filled before the start, 14 bar with levers centred, load plus 20 bar while raising the boom |
| PLC | Program loaded, settings compared with the [settings table](commissioning.md#settings), all of step 5 |
