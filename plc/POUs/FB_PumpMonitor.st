(* Worn pump and oil temperature *)
FUNCTION_BLOCK FB_PumpMonitor
VAR_INPUT
    xReset     : BOOL;
    xEnable    : BOOL;
    lrFlowCmd  : LREAL;           (* flow the valves let through [l/min] *)
    lrPumpSet  : LREAL;           (* [bar] *)
    lrPumpP    : LREAL;           (* [bar] *)
    lrOilTemp  : LREAL;           (* [degC] *)
END_VAR
VAR_OUTPUT
    xWorn      : BOOL;            (* pump cannot hold its pressure although the demand is within its rating *)
    xHot       : BOOL;            (* warning *)
    xTooHot    : BOOL;            (* trip *)
END_VAR
VAR
    tonWorn    : TON;
    tonTrip    : TON;
    lrSetSlow  : LREAL;           (* pressure target, slowed: a pump always trails a quick rise a little *)
END_VAR

IF xReset THEN
    xWorn := FALSE;
    xTooHot := FALSE;
END_IF;

lrSetSlow := lrSetSlow + (lrPumpSet - lrSetSlow) * GVL_Par.TC / 0.15;
tonWorn(
    IN := xEnable AND (lrFlowCmd > 0.4 * GVL_Par.PUMP_FLOW) AND (lrPumpP < MIN(lrPumpSet, lrSetSlow) - 8.0),
    PT := T#800ms);
xWorn := xWorn OR tonWorn.Q;

IF lrOilTemp > GVL_Par.T_WARN THEN
    xHot := TRUE;
ELSIF lrOilTemp < GVL_Par.T_WARN - 3.0 THEN
    xHot := FALSE;
END_IF;
tonTrip(IN := lrOilTemp > GVL_Par.T_TRIP, PT := T#500ms);
xTooHot := xTooHot OR tonTrip.Q;
END_FUNCTION_BLOCK
