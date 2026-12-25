{attribute 'qualified_only'}
(* Machine data and settings. Change values here only, never in the program. *)
VAR_GLOBAL CONSTANT
    TC           : LREAL := 0.01;        (* task cycle time [s], must match the task configuration *)
    PI           : LREAL := 3.14159265358979;

    (* Cylinders and valves. Areas from RE 17332, flows from the chosen spools. *)
    AXIS : ARRAY[1..3] OF ST_AxisPar := [
        (lrStroke := 0.915, lrAreaA := 78.54, lrAreaB := 40.06, lrFlowExt := 90.0, lrFlowRet := 46.0, lrVmax := 0.18, lrAcc := 0.45, lrKp := 6.0, lrKi := 12.0, lrKd := 0.1),
        (lrStroke := 0.729, lrAreaA := 50.27, lrAreaB := 25.64, lrFlowExt := 54.0, lrFlowRet := 27.5, lrVmax := 0.17, lrAcc := 0.50, lrKp := 6.0, lrKi := 12.0, lrKd := 0.1),
        (lrStroke := 0.580, lrAreaA := 31.17, lrAreaB := 15.27, lrFlowExt := 48.0, lrFlowRet := 24.0, lrVmax := 0.24, lrAcc := 0.80, lrKp := 6.0, lrKi := 12.0, lrKd := 0.1)
    ];
    VALVE_START  : LREAL := 0.06;        (* spool travel before oil flows, measured at commissioning *)

    VALVE_LAG    : INT := 7;             (* cycles between a command and the flow it causes *)

    (* Levers and movement *)
    JOY_DEAD     : LREAL := 0.08;        (* lever deadband *)
    END_ZONE     : LREAL := 0.008;       (* soft end stop distance from the end of stroke [m] *)
    END_GAIN     : LREAL := 4.0;         (* slows down over speed / gain metres [1/s] *)
    HOLD_IN      : LREAL := 0.0005;      (* target reached, valve closes [m] *)
    HOLD_OUT     : LREAL := 0.0015;      (* valve opens again [m] *)

    (* Pump: A10VO45 with ER72 pressure control *)
    PUMP_FLOW    : LREAL := 90.0;        (* 45 cm3 at 2000 rpm [l/min] *)
    PUMP_STANDBY : LREAL := 14.0;        (* [bar] *)
    PUMP_MAX     : LREAL := 230.0;       (* working limit, below the 250 bar rating [bar] *)
    PUMP_MARGIN  : LREAL := 20.0;        (* load-sensing margin above the heaviest load [bar] *)

    (* Limits *)
    P_RELIEF     : LREAL := 250.0;       (* port relief valves, the rated pressure of the cylinders [bar] *)
    P_TRIP       : LREAL := 270.0;       (* cylinder overpressure, only possible if a relief valve fails [bar] *)
    T_WARN       : LREAL := 70.0;        (* [degC] *)
    T_TRIP       : LREAL := 80.0;        (* limit of the M4-12 valve block [degC] *)
    T_DERATE     : LREAL := 0.6;         (* speed factor above the warning level *)
    POS_JUMP     : LREAL := 0.008;       (* position change per cycle that no cylinder can make [m] *)
    DRIFT_MAX    : LREAL := 0.0018;      (* movement with all valves closed, unloaded cylinder [m] *)
    DRIFT_PER_BAR: LREAL := 0.00002;     (* added to it for every bar in the cylinder [m] *)

    (* Auto Grade *)
    GRADE_SPEED  : LREAL := 0.35;        (* tip speed at full lever [m/s] *)
    GRADE_ACC    : LREAL := 0.30;        (* [m/s2] *)
    GRADE_ATTACK : LREAL := -1.95;       (* bucket angle to the line [rad] *)
    GRADE_NEAR   : LREAL := 2.1;         (* closest reach to the machine [m] *)
    GRADE_FAR    : LREAL := 5.6;         (* farthest reach that is tried [m] *)
    GRADE_REF    : LREAL := 4.0;         (* reach at which the depth is defined [m] *)
    GRADE_CLEAR  : LREAL := 0.35;        (* clearance above ground while moving to the start [m] *)

    (* Arm geometry. Lengths in m, angles in rad. Checked against the machine model in the tests. *)
    PIVOT_X      : LREAL := 0.25;
    PIVOT_Z      : LREAL := 1.05;
    L_BOOM       : LREAL := 3.10;
    L_ARM        : LREAL := 1.60;
    L_BUCKET     : LREAL := 1.00;
    BOOM_A       : LREAL := 0.6264982;   (* boom pivot to cylinder base *)
    BOOM_B       : LREAL := 1.7262677;   (* boom pivot to rod pin *)
    BOOM_OFF     : LREAL := 1.2461218;
    BOOM_L0      : LREAL := 1.220;       (* cylinder length when closed *)
    ARM_A        : LREAL := 1.6763055;
    ARM_B        : LREAL := 0.4399295;
    ARM_OFF      : LREAL := 0.0864858;
    ARM_L0       : LREAL := 1.340;
    BKT_GX       : LREAL := -1.320;      (* bucket cylinder base, seen from the bucket pivot along the arm *)
    BKT_GZ       : LREAL := 0.330;
    BKT_NX       : LREAL := -0.210;      (* rocker pivot *)
    BKT_ROCKER   : LREAL := 0.400;
    BKT_LINK     : LREAL := 0.360;
    BKT_PIN      : LREAL := 0.215;
    BKT_PINANG   : LREAL := 1.8151424;
    BKT_L0       : LREAL := 0.855;
END_VAR
