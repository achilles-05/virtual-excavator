{attribute 'qualified_only'}
{attribute 'strict'}
(* Operating modes of the machine *)
TYPE E_Mode :
(
    Off       := 0,   (* key off *)
    Ready     := 1,   (* powered, valves closed, waiting for the operator *)
    Manual    := 2,   (* levers command cylinder speed *)
    AutoGrade := 3,   (* one lever moves the bucket tip along the target line *)
    Fault     := 4,   (* a trip alarm is active, machine is in its safe state *)
    EStop     := 5    (* emergency stop pressed, needs release and reset *)
) INT;
END_TYPE
