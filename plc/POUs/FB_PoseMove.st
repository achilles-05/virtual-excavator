(* Moves all three cylinder targets to a set of strokes without asking for more oil than the pump has. *)
FUNCTION_BLOCK FB_PoseMove
VAR_INPUT
    xRun        : BOOL;
    xLoad       : BOOL;                       (* TRUE starts from aStart *)
    aStart      : ARRAY[1..3] OF LREAL;       (* [m] *)
    aTarget     : ARRAY[1..3] OF LREAL;       (* [m] *)
    lrOverride  : LREAL := 1.0;               (* 0 to 1 *)
    lrFlowAvail : LREAL;                      (* [l/min] *)
END_VAR
VAR_OUTPUT
    aPos        : ARRAY[1..3] OF LREAL;
    aSpeed      : ARRAY[1..3] OF LREAL;
    xDone       : BOOL;
END_VAR
VAR
    fbMove      : ARRAY[1..3] OF FB_MoveTo;
    i           : INT;
    lrNeed      : LREAL;
    lrK         : LREAL;
END_VAR

(* Flow needed if every axis that still has to move ran at full speed *)
lrNeed := 1.0;
FOR i := 1 TO 3 DO
    IF ABS(aTarget[i] - aPos[i]) > 0.002 THEN
        lrNeed := lrNeed + GVL_Par.AXIS[i].lrVmax * 6.0
                * SEL(aTarget[i] > aPos[i], GVL_Par.AXIS[i].lrAreaB, GVL_Par.AXIS[i].lrAreaA);
    END_IF;
END_FOR;
lrK := MIN(1.0, 0.85 * lrFlowAvail / lrNeed) * lrOverride;

xDone := TRUE;
FOR i := 1 TO 3 DO
    fbMove[i](
        xRun     := xRun,
        xLoad    := xLoad,
        lrStart  := aStart[i],
        lrTarget := aTarget[i],
        lrVmax   := MAX(0.01, 0.95 * GVL_Par.AXIS[i].lrVmax * lrK),
        lrAcc    := 0.4 * GVL_Par.AXIS[i].lrAcc);
    aPos[i] := fbMove[i].lrPos;
    aSpeed[i] := fbMove[i].lrSpeed;
    xDone := xDone AND fbMove[i].xDone;
END_FOR;
END_FUNCTION_BLOCK
