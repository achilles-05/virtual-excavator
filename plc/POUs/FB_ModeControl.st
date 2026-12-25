(* Operating mode. The order of the checks is the order of priority. *)
FUNCTION_BLOCK FB_ModeControl
VAR_INPUT
    xEStopOk    : BOOL;
    xKeyOn      : BOOL;
    xPilotLever : BOOL;
    xNeutral    : BOOL;           (* all levers centred *)
    xTrip       : BOOL;           (* a trip alarm is active *)
    xManual     : BOOL;           (* buttons *)
    xAuto       : BOOL;
    xReset      : BOOL;           (* one cycle pulse *)
END_VAR
VAR_OUTPUT
    eMode       : E_Mode;
    iHint       : INT;            (* why a mode was refused: 1 = centre the levers, 2 = safety lever *)
END_VAR
VAR
    rtManual    : R_TRIG;
    rtAuto      : R_TRIG;
END_VAR

rtManual(CLK := xManual);
rtAuto(CLK := xAuto);
IF rtManual.Q OR rtAuto.Q OR xReset THEN
    iHint := 0;
END_IF;

IF NOT xEStopOk THEN
    eMode := E_Mode.EStop;
ELSIF NOT xKeyOn THEN
    eMode := E_Mode.Off;
ELSIF xTrip THEN
    eMode := E_Mode.Fault;
ELSE
    CASE eMode OF
        E_Mode.Off:
            eMode := E_Mode.Ready;

        E_Mode.EStop, E_Mode.Fault:
            IF xReset THEN
                eMode := E_Mode.Ready;
            END_IF;

        E_Mode.Ready:
            IF rtManual.Q OR rtAuto.Q THEN
                IF NOT xPilotLever THEN
                    iHint := 2;
                ELSIF NOT xNeutral THEN
                    iHint := 1;           (* a lever left pulled must not start a movement *)
                ELSIF rtManual.Q THEN
                    eMode := E_Mode.Manual;
                ELSE
                    eMode := E_Mode.AutoGrade;
                END_IF;
            END_IF;

        E_Mode.Manual:
            IF NOT xPilotLever THEN
                eMode := E_Mode.Ready;
            ELSIF rtAuto.Q THEN
                IF xNeutral THEN
                    eMode := E_Mode.AutoGrade;
                ELSE
                    iHint := 1;
                END_IF;
            END_IF;

        E_Mode.AutoGrade:
            IF NOT xPilotLever THEN
                eMode := E_Mode.Ready;
            ELSIF rtManual.Q THEN
                IF xNeutral THEN
                    eMode := E_Mode.Manual;
                ELSE
                    iHint := 1;
                END_IF;
            END_IF;
    END_CASE;
END_IF;
END_FUNCTION_BLOCK
