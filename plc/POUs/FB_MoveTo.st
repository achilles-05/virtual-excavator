(* Moves a position target smoothly to a new value: speed up, travel, slow down. *)
FUNCTION_BLOCK FB_MoveTo
VAR_INPUT
    xRun     : BOOL;              (* FALSE slows down and waits *)
    xLoad    : BOOL;              (* TRUE starts from lrStart *)
    lrStart  : LREAL;             (* [m] *)
    lrTarget : LREAL;             (* [m] *)
    lrVmax   : LREAL;             (* [m/s] *)
    lrAcc    : LREAL;             (* [m/s2] *)
END_VAR
VAR_OUTPUT
    lrPos    : LREAL;
    lrSpeed  : LREAL;
    xDone    : BOOL;
END_VAR
VAR
    lrDist   : LREAL;
    lrLimit  : LREAL;
END_VAR

IF xLoad THEN
    lrPos := lrStart;
    lrSpeed := 0.0;
END_IF;

lrDist := lrTarget - lrPos;
lrLimit := 0.0;
IF xRun THEN
    lrLimit := MIN(lrVmax, SQRT(2.0 * lrAcc * ABS(lrDist)));   (* fastest speed that can still stop in time *)
END_IF;
IF lrDist < 0.0 THEN
    lrLimit := -lrLimit;
END_IF;
lrSpeed := LIMIT(lrSpeed - lrAcc * GVL_Par.TC, lrLimit, lrSpeed + lrAcc * GVL_Par.TC);

IF ABS(lrDist) <= ABS(lrSpeed) * GVL_Par.TC + 0.00002 THEN
    lrPos := lrTarget;
    lrSpeed := 0.0;
    xDone := TRUE;
ELSE
    lrPos := lrPos + lrSpeed * GVL_Par.TC;
    xDone := FALSE;
END_IF;
END_FUNCTION_BLOCK
