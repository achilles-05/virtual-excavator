# Sizing

How the parts were chosen. Part data comes from public Rexroth data sheets, listed at the end. This is a design exercise: a supplier has to confirm every part before anyone buys one, and the [open points](#open-points-before-buying) say where.

## What the machine should do

- Work like a 6 t excavator with a 0.17 m³ bucket.
- Move any single cylinder at full speed, and several at once at reduced speed.
- Stay below 230 bar in use, with relief valves at 250 bar.

## Cylinders

<!-- generated:cylinders -->
|  | Boom | Arm | Bucket |
| --- | --- | --- | --- |
| Bore / rod / stroke, mm | 100 / 70 / 915 | 80 / 56 / 729 | 63 / 45 / 580 |
| Piston side / rod side area, cm² | 78.54 / 40.06 | 50.27 / 25.64 | 31.17 / 15.27 |
| Push / pull at 250 bar, kN | 196 / 100 | 126 / 64 | 78 / 38 |
| Top speed set in the PLC, m/s | 0.18 | 0.17 | 0.24 |
| Speed limit of the data sheet, m/s | 0.20 | 0.18 | 0.28 |
| Buckling safety, catalogue rule (bare rod) | 2.7 | 1.9 | 2.6 |
| Buckling safety, stiffer tube counted | 4.5 | 3.5 | 4.2 |
<!-- /generated -->

What that gives at the bucket:

<!-- generated:work -->
| Job | Result |
| --- | --- |
| Boom holds a full bucket (0.17 m³, about 270 kg) with the arm stretched out | needs 69 bar, 230 bar available |
| Largest digging force at the bucket tip, arm cylinder at 230 bar | 19.6 kN |
| Largest digging force at the bucket tip, bucket cylinder at 230 bar | 18.6 kN |
<!-- /generated -->

**Buckling is the weak spot.** The data sheet asks for a safety factor of 3.5 at full stroke and treats the whole length as a bare piston rod. By that rule all three cylinders fall short at 250 bar. The tube is much stiffer than the rod, and counting it over its own length brings all three to 3.5 or more, but the arm cylinder has nothing in reserve. An excavator cylinder with a thicker rod, or the supplier's own calculation, is needed here.

## Valves

One proportional section per cylinder, with a pressure compensator in front of the spool. The rod side needs about half the flow of the piston side, so each spool has a smaller flow on port B.

<!-- generated:valves -->
|  | Boom | Arm | Bucket |
| --- | --- | --- | --- |
| Flow for top speed, extending, l/min | 85 | 51 | 45 |
| Spool flow chosen, port A, l/min | 90 | 54 | 48 |
| Flow for top speed, retracting, l/min | 43 | 26 | 22 |
| Spool flow chosen, port B, l/min | 46 | 27.5 | 24 |
| Return flow while retracting, l/min (section limit 130) | 85 | 51 | 45 |
<!-- /generated -->

Each spool is 5 to 9% larger than top speed needs. That leaves room to trim the speeds at commissioning and still uses nearly the full spool travel, which gives the finest control.

## Pump

<!-- generated:pump -->
| Quantity | Calculation | Result |
| --- | --- | --- |
| Pump flow | 45 cm³ x 2000 rpm | 90 l/min |
| Largest single demand | boom up at top speed | 85 l/min, fits |
| All three at top speed | 85 + 51 + 45 | 181 l/min, twice the pump flow, so the PLC shares |
| Pressure setting | heaviest load + 20 bar | 14 to 230 bar |
| Hydraulic power at the corner | 90 l/min x 230 bar / 600 | 34.5 kW |
| Shaft power at 88% efficiency | 34.5 / 0.88 | 39 kW |
<!-- /generated -->

Feeding all three cylinders at top speed would take a pump of twice the size. An operator rarely asks for that, so the smaller pump with flow sharing was chosen.

The 20 bar margin covers the 10 bar across the compensator and the line losses, with some reserve for quick moves. The hydraulic load-sensing control of the same pump is set between 14 and 22 bar, so 20 bar is a normal value.

## Oil and cooling

<!-- generated:oil -->
| Oil temperature | 20 °C | 45 °C | 53 °C | 70 °C | 80 °C |
| --- | --- | --- | --- | --- | --- |
| Viscosity of ISO VG 46, mm²/s | 134 | 37 | 27 | 15 | 11 |
| What it means | cold start | start of the demo | hottest in the long runs | warning, 60% speed | trip |
<!-- /generated -->

The pump data sheet gives 16 to 36 mm²/s as the best range. At the 70 °C warning the oil is just below it, which is why the PLC cuts the speed there. 80 °C is the limit of the valve block.

<!-- generated:cooler -->
The cooler and tank walls remove 21 kW at 58 °C oil and 25 °C air.
<!-- /generated -->

A simulated 20 minute work run made 4.7 kW of waste heat on average and 10 kW in its hottest minute, so the cooler has twice the capacity it needs. In all 30 minute runs the oil stayed at or below 53 °C.

## Stiffness and control gain

The arm sits on oil columns that act like springs. Its lowest natural frequency is 6.8 Hz (43 rad/s) in the middle of the working range, by hand and in the model. The usual rule for a cylinder position loop is gain < 2 x damping x natural frequency. With a typical damping of 0.1 to 0.2 that gives 9 to 17 1/s. In the tests Auto Grade became unstable above 12, and the program uses 6.

## Parts and sources

| Part | Choice | Source |
| --- | --- | --- |
| Pump | A10VO, size 45, ER72 electric pressure control | [RE 92703, 12.2015](https://hydraulicsonline.com/wp-content/uploads/2019/03/Bosch-Rexroth-A10VSO-series-5x.pdf) |
| Valve block | M4-12, three sections with compensators, electro-hydraulic, spool flows 90/46, 54/27.5 and 48/24 l/min | [R-PL 64276, 08.2010](https://cdn.dzwigi.net.pl/b/v2/R901105086/Document/R-PL%2064276.pdf) (Polish edition) |
| Cylinders | CDH1, 100/70 x 915, 80/56 x 729, 63/45 x 580 | [RE 17332, 07.2021](https://www.boschrexroth.com/media/7ebcaa34-0216-4393-8091-850530916e83) |
| Load-holding valves | Seat valves at the cylinder ports, opened by pilot oil | Function only, no type chosen |
| Oil | ISO VG 46 mineral oil, cleanliness ISO 4406 20/18/15 or better | Limit from the valve data sheet |

## Open points before buying

- **Cylinders:** the CDH1 data sheet is marked "blocked for new applications", so a current series has to be picked. The buckling question above comes with it.
- **Pump:** the data sheet does not make clear whether ER72 is offered for size 45. The product configurator will tell.
- **Engine:** at full flow and 230 bar the pump takes 39 kW. The program has no power limit, so a smaller engine would stall. An engine that size, or a power limit in the PLC, is needed.
- **Spools:** the flows are the values the model uses. The nearest catalogue spools have to be picked, then `lrFlowExt` and `lrFlowRet` set to match.
