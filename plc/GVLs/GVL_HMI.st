{attribute 'qualified_only'}
{attribute 'symbol' := 'readwrite'}
(* Signals shared with the operator screen *)
VAR_GLOBAL
    (* Commands from the screen *)
    xManual       : BOOL;             (* button: Manual *)
    xAuto         : BOOL;             (* button: Auto Grade *)
    xReset        : BOOL;             (* button: Reset *)
    xPoseRun      : BOOL;             (* hold to move to the position below *)
    rPoseBoom     : REAL := 0.70;     (* target strokes [m] *)
    rPoseArm      : REAL := 0.30;
    rPoseBucket   : REAL := 0.48;
    rGradeDepth   : REAL := 0.30;     (* depth of the line below ground, 4 m from the machine [m] *)
    rGradeSlope   : REAL := 0.0;      (* slope of the line, plus = rises away from the machine [deg] *)

    (* Status for the screen *)
    iMode         : INT;              (* see E_Mode *)
    iGrade        : INT;              (* see E_Grade *)
    iAlarm        : INT;              (* first alarm that stopped the machine, 0 = none *)
    iWarning      : INT;              (* active warning, 0 = none *)
    iHint         : INT;              (* 1 = centre the levers, 2 = lower the safety lever, 3 = line out of reach *)
    rPosBoom      : REAL;             (* cylinder strokes as the PLC sees them [m] *)
    rPosArm       : REAL;
    rPosBucket    : REAL;
    rSetBoom      : REAL;             (* position targets [m] *)
    rSetArm       : REAL;
    rSetBucket    : REAL;
    xPosMode      : BOOL;             (* TRUE while position control is active *)
    rFlowNeed     : REAL;             (* oil flow asked for by all cylinders [l/min] *)
    rFlowFactor   : REAL;             (* flow sharing: 1 = everyone gets what they ask for *)
    rPumpSet      : REAL;             (* pump pressure target [bar] *)
    rPumpAct      : REAL;             (* pump pressure [bar] *)
    rOilTemp      : REAL;             (* oil temperature [degC] *)
    rTipX         : REAL;             (* bucket tip calculated from the cylinder sensors [m] *)
    rTipZ         : REAL;
    rTipErr       : REAL;             (* distance of the tip from the target line [m] *)
    rTipErrMax    : REAL;             (* largest distance in this pass [m] *)
    rLineFar      : REAL;             (* reach at which the pass starts and ends [m] *)
    rLineNear     : REAL;
END_VAR
