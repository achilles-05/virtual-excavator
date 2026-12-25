(* One 4 to 20 mA input: scaling, broken wire check, jump check and filter.
   After a fault the last good value is kept until reset. *)
FUNCTION_BLOCK FB_AnalogIn
VAR_INPUT
    lrRaw     : LREAL;            (* input current [mA] *)
    lrAt4     : LREAL;            (* value at 4 mA *)
    lrAt20    : LREAL;            (* value at 20 mA *)
    lrJumpMax : LREAL;            (* largest believable change per cycle, 0 = no check *)
    lrTau     : LREAL;            (* filter time [s], 0 = no filter *)
    xReset    : BOOL;
END_VAR
VAR_OUTPUT
    lrValue   : LREAL;
    xFault    : BOOL;
    xJump     : BOOL;             (* TRUE = the fault was a jump, FALSE = out of range *)
END_VAR
VAR
    xStarted  : BOOL;
    iBad      : INT;
    lrNew     : LREAL;
    lrLast    : LREAL;
END_VAR

IF xReset THEN
    xFault := FALSE;
    xJump := FALSE;
    xStarted := FALSE;
    iBad := 0;
END_IF;

IF (lrRaw < 3.6) OR (lrRaw > 20.8) THEN
    (* Outside the live range. Two cycles in a row rule out a single disturbed sample. *)
    iBad := MIN(iBad + 1, 2);
    IF iBad >= 2 THEN
        xFault := TRUE;
    END_IF;
ELSE
    iBad := 0;
    lrNew := lrAt4 + (lrRaw - 4.0) * (lrAt20 - lrAt4) / 16.0;
    IF NOT xStarted THEN
        lrValue := lrNew;
        lrLast := lrNew;
        xStarted := TRUE;
    ELSIF NOT xFault THEN
        IF (lrJumpMax > 0.0) AND (ABS(lrNew - lrLast) > lrJumpMax) THEN
            xFault := TRUE;
            xJump := TRUE;
        ELSE
            lrLast := lrNew;
            lrValue := lrValue + (lrNew - lrValue) * GVL_Par.TC / (lrTau + GVL_Par.TC);
        END_IF;
    END_IF;
END_IF;
END_FUNCTION_BLOCK
