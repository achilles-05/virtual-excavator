{attribute 'qualified_only'}
{attribute 'strict'}
(* Steps of the Auto Grade sequence *)
TYPE E_Grade :
(
    Idle    := 0,
    Plan    := 1,   (* find how far the bucket can follow the line *)
    Lift    := 2,   (* boom up until the bucket clears the ground *)
    Reach   := 3,   (* arm and bucket to their start positions *)
    Lower   := 4,   (* boom down to the start of the line *)
    Grade   := 5,   (* follow the line *)
    Done    := 6,   (* end of the line reached *)
    NoReach := 7    (* the line is outside the working range *)
) INT;
END_TYPE
