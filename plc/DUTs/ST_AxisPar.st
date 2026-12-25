(* Everything the controller needs to know about one cylinder and its valve section *)
TYPE ST_AxisPar :
STRUCT
    lrStroke   : LREAL;   (* usable stroke [m] *)
    lrAreaA    : LREAL;   (* piston side area [cm2] *)
    lrAreaB    : LREAL;   (* rod side area [cm2] *)
    lrFlowExt  : LREAL;   (* valve flow at full opening, extending [l/min] *)
    lrFlowRet  : LREAL;   (* valve flow at full opening, retracting [l/min] *)
    lrVmax     : LREAL;   (* speed limit [m/s] *)
    lrAcc      : LREAL;   (* ramp for lever commands [m/s2] *)
    lrKp       : LREAL;   (* position gain [1/s] *)
    lrKi       : LREAL;   (* integral gain [1/s2] *)
    lrKd       : LREAL;   (* derivative gain [-] *)
END_STRUCT
END_TYPE
