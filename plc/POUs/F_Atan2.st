(* Angle of the vector (lrX, lrY), -pi to pi. The standard library only has ATAN. *)
FUNCTION F_Atan2 : LREAL
VAR_INPUT
    lrY : LREAL;
    lrX : LREAL;
END_VAR

IF lrX > 0.0 THEN
    F_Atan2 := ATAN(lrY / lrX);
ELSIF lrX < 0.0 THEN
    IF lrY >= 0.0 THEN
        F_Atan2 := ATAN(lrY / lrX) + GVL_Par.PI;
    ELSE
        F_Atan2 := ATAN(lrY / lrX) - GVL_Par.PI;
    END_IF;
ELSIF lrY > 0.0 THEN
    F_Atan2 := GVL_Par.PI / 2.0;
ELSIF lrY < 0.0 THEN
    F_Atan2 := -GVL_Par.PI / 2.0;
ELSE
    F_Atan2 := 0.0;
END_IF;
END_FUNCTION
