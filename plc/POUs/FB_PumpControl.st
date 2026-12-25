(* Electronic load sensing: the pump makes the pressure of the heaviest load plus a margin, and no more. *)
FUNCTION_BLOCK FB_PumpControl
VAR_INPUT
    xEnable    : BOOL;
    aSpeed     : ARRAY[1..3] OF LREAL;   (* speed requests, the sign shows which side is fed *)
    aPresA     : ARRAY[1..3] OF LREAL;   (* [bar] *)
    aPresB     : ARRAY[1..3] OF LREAL;   (* [bar] *)
END_VAR
VAR_OUTPUT
    lrSet      : LREAL := 14.0;          (* pressure target [bar] *)
    rSolenoid  : REAL := 50.0;           (* ER72 solenoid current [mA] *)
END_VAR
VAR
    i          : INT;
    lrLoad     : LREAL;
    lrGoal     : LREAL;
END_VAR

lrGoal := GVL_Par.PUMP_STANDBY;
IF xEnable THEN
    FOR i := 1 TO 3 DO
        IF ABS(aSpeed[i]) > 0.0003 THEN
            lrLoad := SEL(aSpeed[i] > 0.0, aPresB[i], aPresA[i]);
            lrGoal := MAX(lrGoal, lrLoad + GVL_Par.PUMP_MARGIN);
        END_IF;
    END_FOR;
    lrGoal := MIN(lrGoal, GVL_Par.PUMP_MAX);
    (* Up fast so the load does not sag, down slowly so the pump does not hunt *)
    lrSet := LIMIT(lrSet - 150.0 * GVL_Par.TC, lrGoal, lrSet + 1500.0 * GVL_Par.TC);
ELSE
    lrSet := GVL_Par.PUMP_STANDBY;
END_IF;

rSolenoid := LREAL_TO_REAL(50.0 + (lrSet - 14.0) / (250.0 - 14.0) * 550.0);
END_FUNCTION_BLOCK
