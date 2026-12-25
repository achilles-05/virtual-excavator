(* Finds a stuck valve and a leaking cylinder on one axis by comparing what was asked for with what happens. *)
FUNCTION_BLOCK FB_AxisMonitor
VAR_INPUT
    xReset     : BOOL;
    xEnable    : BOOL;            (* pilot oil on and sensors healthy *)
    xAllClosed : BOOL;            (* no cylinder has a movement command *)
    lrSpeedCmd : LREAL;           (* speed request after flow sharing [m/s] *)
    lrPos      : LREAL;           (* [m] *)
    lrStroke   : LREAL;           (* [m] *)
    lrPresA    : LREAL;           (* [bar] *)
    lrPresB    : LREAL;           (* [bar] *)
    lrPumpP    : LREAL;           (* [bar] *)
END_VAR
VAR_OUTPUT
    xStuck     : BOOL;            (* valve does not follow its command *)
    xDrift     : BOOL;            (* cylinder moves with the valve closed *)
    xValveSide : BOOL;            (* the drift came through the valve, the cylinder itself is tight *)
    lrSpeed    : LREAL;           (* measured speed [m/s] *)
END_VAR
VAR
    tonStuck   : TON;
    tonRest    : TON;
    tonWindow  : TON;
    lrPosOld   : LREAL;
    lrPosSlow  : LREAL;
    lrExpect   : LREAL;
    lrPIn      : LREAL;
    tonLocked  : TON;
    tonVerdict : TON;
    lrRef      : LREAL;
    lrLocked   : LREAL;
    xJudged    : BOOL;
    xStarted   : BOOL;
    xExcused   : BOOL;
    xOut       : BOOL;
END_VAR

IF xReset OR NOT xStarted THEN
    xStuck := FALSE;
    xDrift := FALSE;
    xValveSide := FALSE;
    xJudged := FALSE;
    lrPosOld := lrPos;
    lrPosSlow := lrPos;
    lrSpeed := 0.0;
    lrExpect := 0.0;
    xStarted := TRUE;
END_IF;

lrSpeed := lrSpeed + ((lrPos - lrPosOld) / GVL_Par.TC - lrSpeed) * GVL_Par.TC / 0.06;
lrPosOld := lrPos;
lrPosSlow := lrPosSlow + (lrPos - lrPosSlow) * GVL_Par.TC / 0.10;

(* Stuck valve: measured speed stays far from the speed a healthy valve would give *)
lrExpect := lrExpect + (lrSpeedCmd - lrExpect) * GVL_Par.TC / 0.15;
xOut := (lrSpeedCmd > 0.0003) OR ((ABS(lrSpeedCmd) <= 0.0003) AND (lrSpeed > 0.0));   (* direction asked for, or of the actual movement *)
lrPIn := SEL(xOut, lrPresB, lrPresA);                                       (* pressure on the side that takes in oil *)
xExcused := (MAX(lrPresA, lrPresB) > GVL_Par.P_RELIEF - 10.0)              (* the ground pushes oil out through a relief valve *)
         OR ((lrPIn < 3.0) AND (lrSpeed * lrSpeedCmd >= 0.0)
             AND (ABS(lrSpeed) > ABS(lrSpeedCmd)))                         (* the load pulls it along *)
         OR ((ABS(lrSpeedCmd) > 0.0003) AND
            ((lrPumpP < lrPIn + 8.0)                                       (* no oil: a pump problem *)
          OR (lrPIn > GVL_Par.PUMP_MAX - 25.0)                             (* stalled against a load *)
          OR ((lrSpeedCmd > 0.0) AND (lrPos > lrStroke - 0.02))            (* at the end of its stroke *)
          OR ((lrSpeedCmd < 0.0) AND (lrPos < 0.02))));
tonStuck(
    IN := xEnable AND NOT xExcused AND (ABS(lrExpect - lrSpeed) > 0.015 + 0.35 * ABS(lrExpect)),
    PT := T#500ms);
xStuck := xStuck OR tonStuck.Q;

(* Leaking cylinder: it creeps although every valve has been closed for a while.
   A healthy closed spool also lets a little oil through, more at high pressure, so the limit rises with pressure. *)
tonRest(IN := xEnable AND xAllClosed, PT := T#1s);
tonWindow(IN := tonRest.Q AND NOT tonWindow.Q, PT := T#15s);
IF NOT tonRest.Q OR tonWindow.Q THEN
    lrRef := lrPosSlow;
ELSIF ABS(lrPosSlow - lrRef) > GVL_Par.DRIFT_MAX + GVL_Par.DRIFT_PER_BAR * MAX(lrPresA, lrPresB) THEN
    xDrift := TRUE;
END_IF;

(* The trip closes the load-holding valves, which cut the valve off from the cylinder.
   If the cylinder still creeps the leak is inside it. If it stops, the oil went through the valve. *)
tonLocked(IN := xDrift AND NOT xEnable, PT := T#1s);
tonVerdict(IN := tonLocked.Q, PT := T#4s);
IF NOT tonLocked.Q THEN
    lrLocked := lrPosSlow;
ELSIF tonVerdict.Q AND NOT xJudged THEN
    xValveSide := ABS(lrPosSlow - lrLocked) < 0.0004;
    xJudged := TRUE;
END_IF;
END_FUNCTION_BLOCK
