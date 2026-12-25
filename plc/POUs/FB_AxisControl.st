(* Speed request for one cylinder.
   Lever mode: ramps the lever speed so the arm does not jerk.
   Position mode: feedforward (the speed the target is moving at) plus PID on the position error.
   The feedforward goes out at once, the PID gets the target a few cycles later, when the valve has reacted. *)
FUNCTION_BLOCK FB_AxisControl
VAR_INPUT
    xEnable      : BOOL;          (* FALSE stops at once *)
    xPosMode     : BOOL;          (* TRUE = position mode *)
    lrSpeedSet   : LREAL;         (* lever speed, or feedforward speed in position mode [m/s] *)
    lrPosSet     : LREAL;         (* [m] *)
    lrPosAct     : LREAL;         (* [m] *)
    lrFlowFactor : LREAL := 1.0;  (* result of flow sharing, holds the integrator when oil is short *)
    stPar        : ST_AxisPar;
END_VAR
VAR_OUTPUT
    lrSpeedCmd   : LREAL;         (* [m/s] *)
    lrPosErr     : LREAL;         (* [m] *)
END_VAR
VAR
    lrInt        : LREAL;
    lrErrOld     : LREAL;
    lrErrRate    : LREAL;
    lrReq        : LREAL;
    aDelay       : ARRAY[0..GVL_Par.VALVE_LAG - 1] OF LREAL;   (* position targets on their way to the PID *)
    iPos         : INT;
    i            : INT;
    lrLate       : LREAL;
    xHold        : BOOL;
    xWasPos      : BOOL;
END_VAR

IF NOT xEnable OR NOT xPosMode THEN
    lrPosErr := 0.0;
    xWasPos := FALSE;
END_IF;

IF NOT xEnable THEN
    lrSpeedCmd := 0.0;
    lrInt := 0.0;
    xHold := FALSE;
    RETURN;
END_IF;

IF xPosMode THEN
    IF NOT xWasPos THEN
        FOR i := 0 TO GVL_Par.VALVE_LAG - 1 DO
            aDelay[i] := lrPosSet;
        END_FOR;
        lrErrOld := lrPosSet - lrPosAct;     (* no derivative kick on the first cycle *)
        lrErrRate := 0.0;
        lrInt := 0.0;
        xWasPos := TRUE;
    END_IF;
    lrLate := aDelay[iPos];
    aDelay[iPos] := lrPosSet;
    iPos := (iPos + 1) MOD GVL_Par.VALVE_LAG;
    lrPosErr := lrLate - lrPosAct;
    lrErrRate := lrErrRate + ((lrPosErr - lrErrOld) / GVL_Par.TC - lrErrRate) * 0.2;
    lrErrOld := lrPosErr;

    (* At rest on target the valve closes. That saves oil and stops the valve hunting. *)
    IF (ABS(lrSpeedSet) > 0.0005) OR (ABS(lrPosSet - lrLate) > 0.0005) THEN
        xHold := FALSE;
    ELSIF ABS(lrPosErr) < GVL_Par.HOLD_IN THEN
        xHold := TRUE;
    ELSIF ABS(lrPosErr) > GVL_Par.HOLD_OUT THEN
        xHold := FALSE;
    END_IF;

    IF xHold THEN
        lrReq := 0.0;
        lrInt := 0.0;
    ELSE
        lrReq := lrSpeedSet + stPar.lrKp * lrPosErr + lrInt + stPar.lrKd * lrErrRate;
        IF (ABS(lrReq) < stPar.lrVmax) AND (lrFlowFactor > 0.99) THEN
            lrInt := LIMIT(-0.03, lrInt + stPar.lrKi * lrPosErr * GVL_Par.TC, 0.03);
        END_IF;
        lrReq := LIMIT(-stPar.lrVmax, lrReq, stPar.lrVmax);
    END_IF;
ELSE
    lrReq := LIMIT(-stPar.lrVmax, lrSpeedSet, stPar.lrVmax);
    lrReq := LIMIT(lrSpeedCmd - stPar.lrAcc * GVL_Par.TC, lrReq, lrSpeedCmd + stPar.lrAcc * GVL_Par.TC);
END_IF;

(* Soft end stops: the allowed speed falls to zero as the piston comes near its end *)
lrSpeedCmd := LIMIT(
    -MAX(0.0, (lrPosAct - GVL_Par.END_ZONE) * GVL_Par.END_GAIN),
    lrReq,
    MAX(0.0, (stPar.lrStroke - GVL_Par.END_ZONE - lrPosAct) * GVL_Par.END_GAIN));
END_FUNCTION_BLOCK
