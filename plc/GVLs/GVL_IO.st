{attribute 'qualified_only'}
{attribute 'symbol' := 'readwrite'}
(* Field signals. On the bench they arrive over OPC UA from the machine model,
   on a real machine they would be mapped to I/O cards and the CAN bus.
   Comment format: type | description | range or meaning *)
VAR_GLOBAL
    (* Inputs *)
    xEStopOk      : BOOL;   (* DI | Emergency stop chain, normally closed | TRUE = not pressed *)
    xKeyOn        : BOOL;   (* DI | Key switch | TRUE = on *)
    xPilotLever   : BOOL;   (* DI | Safety lever at the seat, enables pilot oil | TRUE = enabled *)
    iJoyBoom      : INT;    (* CAN | Boom lever | -1000 to 1000, plus = raise *)
    iJoyArm       : INT;    (* CAN | Arm lever, also the Auto Grade lever | -1000 to 1000, plus = pull in *)
    iJoyBucket    : INT;    (* CAN | Bucket lever | -1000 to 1000, plus = curl in *)
    rPosBoom_mA   : REAL;   (* AI | Boom cylinder position | 4 to 20 mA = 0 to 915 mm *)
    rPosArm_mA    : REAL;   (* AI | Arm cylinder position | 4 to 20 mA = 0 to 729 mm *)
    rPosBucket_mA : REAL;   (* AI | Bucket cylinder position | 4 to 20 mA = 0 to 580 mm *)
    rBoomA_mA     : REAL;   (* AI | Boom pressure, piston side | 4 to 20 mA = 0 to 400 bar *)
    rBoomB_mA     : REAL;   (* AI | Boom pressure, rod side | 4 to 20 mA = 0 to 400 bar *)
    rArmA_mA      : REAL;   (* AI | Arm pressure, piston side | 4 to 20 mA = 0 to 400 bar *)
    rArmB_mA      : REAL;   (* AI | Arm pressure, rod side | 4 to 20 mA = 0 to 400 bar *)
    rBucketA_mA   : REAL;   (* AI | Bucket pressure, piston side | 4 to 20 mA = 0 to 400 bar *)
    rBucketB_mA   : REAL;   (* AI | Bucket pressure, rod side | 4 to 20 mA = 0 to 400 bar *)
    rPump_mA      : REAL;   (* AI | Pump pressure | 4 to 20 mA = 0 to 400 bar *)
    rOilTemp_mA   : REAL;   (* AI | Oil temperature in the tank | 4 to 20 mA = -20 to 120 degC *)
    uiLifeIn      : UINT;   (* LINK | Life counter from the I/O side | must keep changing *)

    (* Outputs *)
    rValveBoom    : REAL;   (* CAN | Boom valve spool command | -100 to 100 %, plus = extend *)
    rValveArm     : REAL;   (* CAN | Arm valve spool command | -100 to 100 %, plus = extend *)
    rValveBucket  : REAL;   (* CAN | Bucket valve spool command | -100 to 100 %, plus = extend *)
    rPumpSol_mA   : REAL;   (* PWM | Pump pressure solenoid, ER72 control | 50 to 600 mA = 14 to 250 bar *)
    xPilotValve   : BOOL;   (* DO | Pilot oil valve, also opens the load-holding valves | TRUE = movement possible *)
    xBeacon       : BOOL;   (* DO | Alarm beacon | TRUE = on *)
    uiLifeOut     : UINT;   (* LINK | Life counter from the PLC | changes every cycle *)
END_VAR
