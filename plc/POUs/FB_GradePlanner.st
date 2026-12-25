(* Auto Grade. While the lever is pulled the bucket moves to the start of the line and then follows it.
   Output is a position target and a feedforward speed for each cylinder. *)
FUNCTION_BLOCK FB_GradePlanner
VAR_INPUT
    xEnable     : BOOL;
    lrLever     : LREAL;                      (* 0 to 1, pull to move *)
    lrDepth     : LREAL;                      (* [m] below ground at GRADE_REF *)
    lrSlope     : LREAL;                      (* [rad], plus = rises away from the machine *)
    aPosAct     : ARRAY[1..3] OF LREAL;       (* cylinder strokes [m] *)
    lrTipX      : LREAL;                      (* bucket tip from the sensors [m] *)
    lrTipZ      : LREAL;
    lrFollowErr : LREAL;                      (* largest position error of the three cylinders [m] *)
    lrFlowAvail : LREAL;                      (* [l/min] *)
    lrOverride  : LREAL := 1.0;               (* 0 to 1, lowered when the oil is hot *)
END_VAR
VAR_OUTPUT
    eState      : E_Grade;
    xMove       : BOOL;                       (* TRUE = valves may open *)
    aPosSet     : ARRAY[1..3] OF LREAL;       (* [m] *)
    aSpeedFF    : ARRAY[1..3] OF LREAL;       (* [m/s] *)
    lrStartX    : LREAL;                      (* far end of the pass [m] *)
    lrEndX      : LREAL;                      (* near end of the pass [m] *)
    lrTipErr    : LREAL;                      (* distance of the tip from the line, plus = above [m] *)
    lrTipErrMax : LREAL;                      (* largest distance in this pass [m] *)
END_VAR
VAR
    fbPose      : FB_PoseMove;
    tofMove     : TOF;
    tonSettle   : TON;
    i           : INT;
    iStep       : INT;                        (* sub-step while planning *)
    xPull       : BOOL;
    xOk         : BOOL;
    xLoad       : BOOL;
    aStart      : ARRAY[1..3] OF LREAL;       (* strokes when the lever was pulled *)
    aLine       : ARRAY[1..3] OF LREAL;       (* strokes at the start of the line *)
    aTarget     : ARRAY[1..3] OF LREAL;
    aRaw        : ARRAY[1..3] OF LREAL;
    aNew        : ARRAY[1..3] OF LREAL;
    lrX         : LREAL;
    lrLift      : LREAL;                      (* boom stroke that clears the ground *)
    lrLow       : LREAL;
    lrFx, lrFz, lrFphi, lrFwrist : LREAL;
    lrA         : LREAL;                      (* slope and depth, frozen for this pass *)
    lrD         : LREAL;
    lrLen       : LREAL;
    lrS         : LREAL;                      (* distance travelled along the line [m] *)
    lrV         : LREAL;                      (* speed along the line [m/s] *)
    lrGoal      : LREAL;
    lrNeed      : LREAL;
    lrFlowV     : LREAL;                      (* speed the pump can support [m/s] *)
END_VAR

xPull := xEnable AND (lrLever > 0.05);
tofMove(IN := xPull, PT := T#600ms);          (* time to slow down after the lever is released *)

IF NOT xEnable THEN
    eState := E_Grade.Idle;
    xMove := FALSE;
    lrV := 0.0;
    FOR i := 1 TO 3 DO
        aPosSet[i] := aPosAct[i];
        aSpeedFF[i] := 0.0;
    END_FOR;
    RETURN;
END_IF;

(* The bucket must stand still at the start of the line before the pass begins *)
tonSettle(IN := (eState = E_Grade.Lower) AND fbPose.xDone AND (lrFollowErr < 0.002), PT := T#250ms);

xLoad := FALSE;
CASE eState OF
    E_Grade.Idle:
        IF xPull THEN
            lrA := lrSlope;
            lrD := lrDepth;
            aStart := aPosAct;
            lrX := GVL_Par.GRADE_FAR;
            iStep := 0;
            eState := E_Grade.Plan;
        END_IF;

    E_Grade.Plan:
        (* One trial per cycle keeps the task time short *)
        IF iStep < 2 THEN
            xOk := F_InverseKin(
                lrTipX := lrX,
                lrTipZ := (lrX - GVL_Par.GRADE_REF) * TAN(lrA) - lrD,
                lrPhi  := GVL_Par.GRADE_ATTACK + lrA,
                lrBoom => aNew[1], lrArm => aNew[2], lrBucket => aNew[3]);
            xOk := xOk AND (lrX >= GVL_Par.GRADE_NEAR);
            IF (iStep = 0) AND xOk THEN
                lrStartX := lrX;              (* first point that can be reached, coming from outside *)
                aLine := aNew;
                iStep := 1;
            ELSIF (iStep = 1) AND NOT xOk THEN
                iStep := 2;                   (* last point that can be reached, going inwards *)
            ELSIF lrX < GVL_Par.GRADE_NEAR THEN
                eState := E_Grade.NoReach;
            END_IF;
            IF iStep = 1 THEN
                lrEndX := lrX;
            END_IF;
            lrX := lrX - 0.05;
            IF iStep = 2 THEN
                lrLift := MAX(aStart[1], aLine[1]);
                IF lrStartX - lrEndX < 0.5 THEN
                    eState := E_Grade.NoReach;
                END_IF;
            END_IF;
        ELSE
            (* Raise the boom in steps until the whole arm and bucket swing stays clear of the ground *)
            lrLow := 10.0;
            FOR i := 0 TO 8 DO
                xOk := F_ForwardKin(
                    lrBoom   := lrLift,
                    lrArm    := aStart[2] + (aLine[2] - aStart[2]) * INT_TO_LREAL(i) / 8.0,
                    lrBucket := aStart[3] + (aLine[3] - aStart[3]) * INT_TO_LREAL(i) / 8.0,
                    lrTipX => lrFx, lrTipZ => lrFz, lrPhi => lrFphi, lrWristZ => lrFwrist);
                lrLow := MIN(lrLow, MIN(lrFz, lrFwrist));
            END_FOR;
            IF (lrLow > GVL_Par.GRADE_CLEAR) OR (lrLift > GVL_Par.AXIS[1].lrStroke - 0.06) THEN
                aTarget[1] := lrLift;
                aTarget[2] := aStart[2];
                aTarget[3] := aStart[3];
                aStart := aPosAct;
                xLoad := TRUE;
                eState := E_Grade.Lift;
            ELSE
                lrLift := lrLift + 0.02;
            END_IF;
        END_IF;

    E_Grade.Lift:
        IF ABS(fbPose.aPos[1] - aTarget[1]) < 0.03 THEN
            aTarget[2] := aLine[2];
            aTarget[3] := aLine[3];
            eState := E_Grade.Reach;
        END_IF;

    E_Grade.Reach:
        IF (ABS(fbPose.aPos[2] - aTarget[2]) < 0.02) AND (ABS(fbPose.aPos[3] - aTarget[3]) < 0.02) THEN
            aTarget[1] := aLine[1];
            eState := E_Grade.Lower;
        END_IF;

    E_Grade.Lower:
        IF tonSettle.Q THEN
            lrLen := (lrStartX - lrEndX) / COS(lrA);
            lrS := 0.0;
            lrV := 0.0;
            lrFlowV := GVL_Par.GRADE_SPEED;
            lrTipErrMax := 0.0;
            aRaw := aLine;
            aPosSet := aLine;
            eState := E_Grade.Grade;
        END_IF;

    E_Grade.Grade:
        (* Speed along the line: lever, pump flow, following error and distance to go all set a limit *)
        lrGoal := 0.0;
        IF xPull THEN
            lrGoal := MIN(LIMIT(0.0, lrLever, 1.0) * lrOverride * GVL_Par.GRADE_SPEED, lrFlowV);
            lrGoal := lrGoal * LIMIT(0.0, 1.5 - lrFollowErr / 0.010, 1.0);
            lrGoal := MIN(lrGoal, SQRT(2.0 * GVL_Par.GRADE_ACC * MAX(0.0, lrLen - lrS)));
        END_IF;
        lrV := LIMIT(lrV - 2.0 * GVL_Par.GRADE_ACC * GVL_Par.TC, lrGoal, lrV + GVL_Par.GRADE_ACC * GVL_Par.TC);
        lrS := MIN(lrS + lrV * GVL_Par.TC, lrLen);

        xOk := F_InverseKin(
            lrTipX := lrStartX - lrS * COS(lrA),
            lrTipZ := (lrStartX - lrS * COS(lrA) - GVL_Par.GRADE_REF) * TAN(lrA) - lrD,
            lrPhi  := GVL_Par.GRADE_ATTACK + lrA,
            lrBoom => aNew[1], lrArm => aNew[2], lrBucket => aNew[3]);

        lrNeed := 1.0;
        FOR i := 1 TO 3 DO
            aSpeedFF[i] := (aNew[i] - aRaw[i]) / GVL_Par.TC;
            aRaw[i] := aNew[i];
            aPosSet[i] := aNew[i];
            lrNeed := lrNeed + ABS(aSpeedFF[i]) * 6.0
                    * SEL(aSpeedFF[i] > 0.0, GVL_Par.AXIS[i].lrAreaB, GVL_Par.AXIS[i].lrAreaA);
        END_FOR;
        IF lrV > 0.02 THEN
            lrFlowV := lrV * 0.85 * lrFlowAvail / lrNeed;
        END_IF;

        lrTipErr := (lrTipZ + lrD - (lrTipX - GVL_Par.GRADE_REF) * TAN(lrA)) * COS(lrA);
        lrTipErrMax := MAX(lrTipErrMax, ABS(lrTipErr));

        IF (lrLen - lrS < 0.002) AND (lrFollowErr < 0.003) THEN
            eState := E_Grade.Done;
        END_IF;

    E_Grade.Done, E_Grade.NoReach:
        IF NOT xPull THEN
            eState := E_Grade.Idle;           (* release and pull again for a new pass *)
        END_IF;
END_CASE;

(* Moves outside the line use the shared position ramp *)
IF (eState = E_Grade.Lift) OR (eState = E_Grade.Reach) OR (eState = E_Grade.Lower) THEN
    fbPose(
        xRun        := xPull,
        xLoad       := xLoad,
        aStart      := aStart,
        aTarget     := aTarget,
        lrOverride  := lrOverride * SEL(eState = E_Grade.Lower, 1.0, 0.6),
        lrFlowAvail := lrFlowAvail);
    aPosSet := fbPose.aPos;
    aSpeedFF := fbPose.aSpeed;
ELSIF eState <> E_Grade.Grade THEN
    FOR i := 1 TO 3 DO
        aPosSet[i] := aPosAct[i];
        aSpeedFF[i] := 0.0;
    END_FOR;
END_IF;

xMove := tofMove.Q AND ((eState = E_Grade.Lift) OR (eState = E_Grade.Reach)
      OR (eState = E_Grade.Lower) OR (eState = E_Grade.Grade));
END_FUNCTION_BLOCK
