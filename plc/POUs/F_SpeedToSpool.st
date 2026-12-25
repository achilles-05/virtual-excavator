(* Spool command in percent for a wanted cylinder speed.
   The pressure compensator makes flow follow the opening, so speed * area gives the opening directly. *)
FUNCTION F_SpeedToSpool : LREAL
VAR_INPUT
    lrSpeed : LREAL;              (* [m/s] *)
    stPar   : ST_AxisPar;
END_VAR
VAR
    lrOpen  : LREAL;
END_VAR

IF lrSpeed > 0.0 THEN
    lrOpen := lrSpeed * stPar.lrAreaA * 6.0 / stPar.lrFlowExt;    (* m/s * cm2 * 6 = l/min *)
ELSE
    lrOpen := lrSpeed * stPar.lrAreaB * 6.0 / stPar.lrFlowRet;
END_IF;

IF ABS(lrOpen) < 0.002 THEN
    F_SpeedToSpool := 0.0;
ELSIF lrOpen > 0.0 THEN
    F_SpeedToSpool := 100.0 * MIN(1.0, GVL_Par.VALVE_START + (1.0 - GVL_Par.VALVE_START) * lrOpen);
ELSE
    F_SpeedToSpool := -100.0 * MIN(1.0, GVL_Par.VALVE_START - (1.0 - GVL_Par.VALVE_START) * lrOpen);
END_IF;
END_FUNCTION
