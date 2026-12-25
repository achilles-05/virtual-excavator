(* Excavator controller. Runs every 10 ms: read, check, decide, move, write. *)
PROGRAM PRG_Main
VAR
    fbPos        : ARRAY[1..3] OF FB_AnalogIn;
    fbPresA      : ARRAY[1..3] OF FB_AnalogIn;
    fbPresB      : ARRAY[1..3] OF FB_AnalogIn;
    fbPumpP      : FB_AnalogIn;
    fbTemp       : FB_AnalogIn;
    fbAxisMon    : ARRAY[1..3] OF FB_AxisMonitor;
    fbPumpMon    : FB_PumpMonitor;
    fbMode       : FB_ModeControl;
    fbPose       : FB_PoseMove;
    fbGrade      : FB_GradePlanner;
    fbAxis       : ARRAY[1..3] OF FB_AxisControl;
    fbPump       : FB_PumpControl;
    rtReset      : R_TRIG;
    rtPose       : R_TRIG;
    tonOverP     : TON;
    tonLink      : TON;

    i            : INT;
    aPosRaw      : ARRAY[1..3] OF LREAL;
    aPresRawA    : ARRAY[1..3] OF LREAL;
    aPresRawB    : ARRAY[1..3] OF LREAL;
    aPos         : ARRAY[1..3] OF LREAL;      (* cylinder strokes [m] *)
    aPresA       : ARRAY[1..3] OF LREAL;      (* [bar] *)
    aPresB       : ARRAY[1..3] OF LREAL;      (* [bar] *)
    aJoy         : ARRAY[1..3] OF LREAL;      (* levers after deadband, -1 to 1 *)
    aPoseTarget  : ARRAY[1..3] OF LREAL;
    aPosSet      : ARRAY[1..3] OF LREAL;      (* [m] *)
    aSpeedSet    : ARRAY[1..3] OF LREAL;      (* [m/s] *)
    aSpeed       : ARRAY[1..3] OF LREAL;      (* speed after flow sharing [m/s] *)
    aSpool       : ARRAY[1..3] OF LREAL;      (* [%] *)

    xReset       : BOOL;
    xSensorsOk   : BOOL;
    xNeutral     : BOOL;
    xAllClosed   : BOOL := TRUE;
    xMoveOk      : BOOL;                      (* mode allows movement *)
    xPosMode     : BOOL;
    xValvesOn    : BOOL;
    xPoseActive  : BOOL;
    xOverP       : BOOL;
    xLinkLost    : BOOL;
    iTrip        : INT;                       (* alarm found in this cycle *)
    iFirst       : INT;                       (* alarm that stopped the machine *)
    uiLifeOld    : UINT;

    lrTipX, lrTipZ, lrTipPhi, lrWristZ : LREAL;
    xKin         : BOOL;
    lrFlowNeed   : LREAL;                     (* [l/min] *)
    lrFlowAvail  : LREAL;                     (* [l/min] *)
    lrFactor     : LREAL := 1.0;              (* flow sharing factor *)
    lrDerate     : LREAL;
    lrFollow     : LREAL;
END_VAR

(* ---- 1. Read inputs ---------------------------------------------------- *)
rtReset(CLK := GVL_HMI.xReset);
xReset := rtReset.Q;

aPosRaw[1] := GVL_IO.rPosBoom_mA;   aPresRawA[1] := GVL_IO.rBoomA_mA;   aPresRawB[1] := GVL_IO.rBoomB_mA;
aPosRaw[2] := GVL_IO.rPosArm_mA;    aPresRawA[2] := GVL_IO.rArmA_mA;    aPresRawB[2] := GVL_IO.rArmB_mA;
aPosRaw[3] := GVL_IO.rPosBucket_mA; aPresRawA[3] := GVL_IO.rBucketA_mA; aPresRawB[3] := GVL_IO.rBucketB_mA;

xSensorsOk := TRUE;
FOR i := 1 TO 3 DO
    fbPos[i](lrRaw := aPosRaw[i], lrAt4 := 0.0, lrAt20 := GVL_Par.AXIS[i].lrStroke,
             lrJumpMax := GVL_Par.POS_JUMP, lrTau := 0.0, xReset := xReset);
    fbPresA[i](lrRaw := aPresRawA[i], lrAt4 := 0.0, lrAt20 := 400.0, lrJumpMax := 0.0, lrTau := 0.02, xReset := xReset);
    fbPresB[i](lrRaw := aPresRawB[i], lrAt4 := 0.0, lrAt20 := 400.0, lrJumpMax := 0.0, lrTau := 0.02, xReset := xReset);
    aPos[i] := fbPos[i].lrValue;
    aPresA[i] := fbPresA[i].lrValue;
    aPresB[i] := fbPresB[i].lrValue;
    xSensorsOk := xSensorsOk AND NOT fbPos[i].xFault AND NOT fbPresA[i].xFault AND NOT fbPresB[i].xFault;
END_FOR;
fbPumpP(lrRaw := GVL_IO.rPump_mA, lrAt4 := 0.0, lrAt20 := 400.0, lrJumpMax := 0.0, lrTau := 0.02, xReset := xReset);
fbTemp(lrRaw := GVL_IO.rOilTemp_mA, lrAt4 := -20.0, lrAt20 := 120.0, lrJumpMax := 0.0, lrTau := 1.0, xReset := xReset);
xSensorsOk := xSensorsOk AND NOT fbPumpP.xFault AND NOT fbTemp.xFault;

aJoy[1] := INT_TO_LREAL(GVL_IO.iJoyBoom) / 1000.0;
aJoy[2] := INT_TO_LREAL(GVL_IO.iJoyArm) / 1000.0;
aJoy[3] := INT_TO_LREAL(GVL_IO.iJoyBucket) / 1000.0;
xNeutral := TRUE;
FOR i := 1 TO 3 DO
    IF ABS(aJoy[i]) < GVL_Par.JOY_DEAD THEN
        aJoy[i] := 0.0;
    ELSE
        aJoy[i] := LIMIT(-1.0, (ABS(aJoy[i]) - GVL_Par.JOY_DEAD) / (1.0 - GVL_Par.JOY_DEAD), 1.0)
                 * SEL(aJoy[i] > 0.0, -1.0, 1.0);
        xNeutral := FALSE;
    END_IF;
END_FOR;

xKin := F_ForwardKin(lrBoom := aPos[1], lrArm := aPos[2], lrBucket := aPos[3],
                     lrTipX => lrTipX, lrTipZ => lrTipZ, lrPhi => lrTipPhi, lrWristZ => lrWristZ);

(* ---- 2. Look for faults. They are judged on what was commanded last cycle ---- *)
iTrip := 0;
tonLink(IN := GVL_IO.uiLifeIn = uiLifeOld, PT := T#500ms);
uiLifeOld := GVL_IO.uiLifeIn;
xLinkLost := (xLinkLost AND NOT xReset) OR tonLink.Q;

tonOverP(IN := MAX(MAX(MAX(aPresA[1], aPresB[1]), MAX(aPresA[2], aPresB[2])), MAX(aPresA[3], aPresB[3])) > GVL_Par.P_TRIP,
         PT := T#100ms);
xOverP := (xOverP AND NOT xReset) OR tonOverP.Q;

fbPumpMon(xReset := xReset, xEnable := GVL_IO.xPilotValve AND xSensorsOk, lrFlowCmd := lrFlowNeed * lrFactor,
          lrPumpSet := fbPump.lrSet, lrPumpP := fbPumpP.lrValue, lrOilTemp := fbTemp.lrValue);
FOR i := 1 TO 3 DO
    fbAxisMon[i](xReset := xReset, xEnable := GVL_IO.xPilotValve AND xSensorsOk, xAllClosed := xAllClosed,
                 lrSpeedCmd := aSpeed[i], lrPos := aPos[i], lrStroke := GVL_Par.AXIS[i].lrStroke,
                 lrPresA := aPresA[i], lrPresB := aPresB[i], lrPumpP := fbPumpP.lrValue);
END_FOR;

(* Lowest priority first, so the most useful alarm wins if two appear together *)
IF fbPumpMon.xTooHot THEN iTrip := 501; END_IF;
IF xOverP THEN iTrip := 402; END_IF;
IF fbPumpMon.xWorn THEN iTrip := 401; END_IF;
FOR i := 1 TO 3 DO
    IF fbAxisMon[i].xDrift THEN iTrip := SEL(fbAxisMon[i].xValveSide, 200 + i, 100 + i); END_IF;
END_FOR;
FOR i := 1 TO 3 DO
    IF fbAxisMon[i].xStuck THEN iTrip := 100 + i; END_IF;
END_FOR;
IF fbPumpP.xFault OR fbTemp.xFault THEN iTrip := 304; END_IF;
FOR i := 1 TO 3 DO
    IF fbPresA[i].xFault OR fbPresB[i].xFault THEN iTrip := 304; END_IF;
END_FOR;
FOR i := 1 TO 3 DO
    IF fbPos[i].xFault THEN iTrip := 300 + i; END_IF;
END_FOR;
IF xLinkLost THEN iTrip := 601; END_IF;

IF iTrip = 0 THEN
    iFirst := 0;
ELSIF (iFirst = 0) OR ((iFirst > 200) AND (iFirst < 204) AND (iTrip = iFirst - 100)) THEN
    iFirst := iTrip;                          (* the second case is a drift alarm traced to the valve *)
END_IF;

(* ---- 3. Operating mode ------------------------------------------------- *)
fbMode(xEStopOk := GVL_IO.xEStopOk, xKeyOn := GVL_IO.xKeyOn, xPilotLever := GVL_IO.xPilotLever,
       xNeutral := xNeutral, xTrip := iFirst <> 0,
       xManual := GVL_HMI.xManual, xAuto := GVL_HMI.xAuto, xReset := xReset);
xMoveOk := (fbMode.eMode = E_Mode.Manual) OR (fbMode.eMode = E_Mode.AutoGrade);
lrDerate := SEL(fbPumpMon.xHot, 1.0, GVL_Par.T_DERATE);

(* ---- 4. Movement requests ---------------------------------------------- *)
(* Oil the pump can deliver, less its own leakage at the present pressure and a reserve for valve tolerance *)
lrFlowAvail := GVL_Par.PUMP_FLOW * (0.93 - 0.0003 * fbPumpP.lrValue);

(* Move to a stored position: runs while the button is held and no lever is touched *)
aPoseTarget[1] := LIMIT(0.02, REAL_TO_LREAL(GVL_HMI.rPoseBoom), GVL_Par.AXIS[1].lrStroke - 0.02);
aPoseTarget[2] := LIMIT(0.02, REAL_TO_LREAL(GVL_HMI.rPoseArm), GVL_Par.AXIS[2].lrStroke - 0.02);
aPoseTarget[3] := LIMIT(0.02, REAL_TO_LREAL(GVL_HMI.rPoseBucket), GVL_Par.AXIS[3].lrStroke - 0.02);
rtPose(CLK := GVL_HMI.xPoseRun AND (fbMode.eMode = E_Mode.Manual) AND xNeutral);
IF rtPose.Q THEN
    xPoseActive := TRUE;
ELSIF NOT rtPose.CLK THEN
    xPoseActive := FALSE;
END_IF;
IF xPoseActive THEN
    fbPose(xRun := TRUE, xLoad := rtPose.Q, aStart := aPos, aTarget := aPoseTarget,
           lrOverride := lrDerate, lrFlowAvail := lrFlowAvail);
END_IF;

lrFollow := MAX(MAX(ABS(fbAxis[1].lrPosErr), ABS(fbAxis[2].lrPosErr)), ABS(fbAxis[3].lrPosErr));
fbGrade(xEnable := fbMode.eMode = E_Mode.AutoGrade, lrLever := aJoy[2],
        lrDepth := LIMIT(0.0, REAL_TO_LREAL(GVL_HMI.rGradeDepth), 0.8),
        lrSlope := LIMIT(-12.0, REAL_TO_LREAL(GVL_HMI.rGradeSlope), 12.0) * GVL_Par.PI / 180.0,
        aPosAct := aPos, lrTipX := lrTipX, lrTipZ := lrTipZ, lrFollowErr := lrFollow,
        lrFlowAvail := lrFlowAvail, lrOverride := lrDerate);

xPosMode := xPoseActive OR (fbMode.eMode = E_Mode.AutoGrade);
xValvesOn := xMoveOk AND ((fbMode.eMode = E_Mode.Manual) OR fbGrade.xMove);
FOR i := 1 TO 3 DO
    IF xPoseActive THEN
        aPosSet[i] := fbPose.aPos[i];
        aSpeedSet[i] := fbPose.aSpeed[i];
    ELSIF xPosMode THEN
        aPosSet[i] := fbGrade.aPosSet[i];
        aSpeedSet[i] := fbGrade.aSpeedFF[i];
    ELSE
        aPosSet[i] := aPos[i];
        aSpeedSet[i] := aJoy[i] * GVL_Par.AXIS[i].lrVmax * lrDerate;
    END_IF;
    fbAxis[i](xEnable := xValvesOn, xPosMode := xPosMode, lrSpeedSet := aSpeedSet[i], lrPosSet := aPosSet[i],
              lrPosAct := aPos[i], lrFlowFactor := lrFactor, stPar := GVL_Par.AXIS[i]);
END_FOR;

(* ---- 5. Flow sharing, valves and pump ---------------------------------- *)
(* If the cylinders ask for more oil than the pump has, all of them slow down by the same factor *)
lrFlowNeed := 0.0;
FOR i := 1 TO 3 DO
    lrFlowNeed := lrFlowNeed + ABS(fbAxis[i].lrSpeedCmd) * 6.0
                * SEL(fbAxis[i].lrSpeedCmd > 0.0, GVL_Par.AXIS[i].lrAreaB, GVL_Par.AXIS[i].lrAreaA);
END_FOR;
lrFactor := 1.0;
IF lrFlowNeed > lrFlowAvail THEN
    lrFactor := lrFlowAvail / lrFlowNeed;
END_IF;

xAllClosed := TRUE;
FOR i := 1 TO 3 DO
    aSpeed[i] := fbAxis[i].lrSpeedCmd * lrFactor;
    aSpool[i] := F_SpeedToSpool(lrSpeed := aSpeed[i], stPar := GVL_Par.AXIS[i]);
    xAllClosed := xAllClosed AND (ABS(aSpool[i]) < 0.1);
END_FOR;
fbPump(xEnable := xMoveOk, aSpeed := aSpeed, aPresA := aPresA, aPresB := aPresB);

(* ---- 6. Write outputs -------------------------------------------------- *)
(* In every mode except Manual and Auto Grade: valves closed, pilot oil off, pump at standby *)
GVL_IO.rValveBoom   := LREAL_TO_REAL(SEL(xMoveOk, 0.0, aSpool[1]));
GVL_IO.rValveArm    := LREAL_TO_REAL(SEL(xMoveOk, 0.0, aSpool[2]));
GVL_IO.rValveBucket := LREAL_TO_REAL(SEL(xMoveOk, 0.0, aSpool[3]));
GVL_IO.rPumpSol_mA  := fbPump.rSolenoid;
GVL_IO.xPilotValve  := xMoveOk;
GVL_IO.xBeacon      := (fbMode.eMode = E_Mode.Fault) OR (fbMode.eMode = E_Mode.EStop) OR fbPumpMon.xHot;
GVL_IO.uiLifeOut    := GVL_IO.uiLifeOut + 1;

GVL_HMI.iMode       := fbMode.eMode;
GVL_HMI.iGrade      := fbGrade.eState;
GVL_HMI.iAlarm      := iFirst;
GVL_HMI.iWarning    := SEL(fbPumpMon.xHot, 0, 500);
GVL_HMI.iHint       := SEL(fbGrade.eState = E_Grade.NoReach, fbMode.iHint, 3);
GVL_HMI.rPosBoom    := LREAL_TO_REAL(aPos[1]);
GVL_HMI.rPosArm     := LREAL_TO_REAL(aPos[2]);
GVL_HMI.rPosBucket  := LREAL_TO_REAL(aPos[3]);
GVL_HMI.rSetBoom    := LREAL_TO_REAL(aPosSet[1]);
GVL_HMI.rSetArm     := LREAL_TO_REAL(aPosSet[2]);
GVL_HMI.rSetBucket  := LREAL_TO_REAL(aPosSet[3]);
GVL_HMI.xPosMode    := xPosMode AND xValvesOn;
GVL_HMI.rFlowNeed   := LREAL_TO_REAL(lrFlowNeed);
GVL_HMI.rFlowFactor := LREAL_TO_REAL(lrFactor);
GVL_HMI.rPumpSet    := LREAL_TO_REAL(fbPump.lrSet);
GVL_HMI.rPumpAct    := LREAL_TO_REAL(fbPumpP.lrValue);
GVL_HMI.rOilTemp    := LREAL_TO_REAL(fbTemp.lrValue);
GVL_HMI.rTipX       := LREAL_TO_REAL(lrTipX);
GVL_HMI.rTipZ       := LREAL_TO_REAL(lrTipZ);
GVL_HMI.rTipErr     := LREAL_TO_REAL(fbGrade.lrTipErr);
GVL_HMI.rTipErrMax  := LREAL_TO_REAL(fbGrade.lrTipErrMax);
GVL_HMI.rLineFar    := LREAL_TO_REAL(fbGrade.lrStartX);
GVL_HMI.rLineNear   := LREAL_TO_REAL(fbGrade.lrEndX);
END_PROGRAM
