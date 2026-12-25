(* Angle between sides lrA and lrB of a triangle whose third side is lrC. Always returns a valid angle. *)
FUNCTION F_CosRule : LREAL
VAR_INPUT
    lrA : LREAL;
    lrB : LREAL;
    lrC : LREAL;
END_VAR

F_CosRule := ACOS(LIMIT(-1.0, (lrA * lrA + lrB * lrB - lrC * lrC) / (2.0 * lrA * lrB), 1.0));
END_FUNCTION
