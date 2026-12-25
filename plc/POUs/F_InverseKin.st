(* Cylinder strokes that put the bucket tip at a point with a given bucket angle.
   Returns FALSE when the point cannot be reached. *)
FUNCTION F_InverseKin : BOOL
VAR_INPUT
    lrTipX : LREAL;
    lrTipZ : LREAL;
    lrPhi  : LREAL;     (* bucket angle to the horizontal [rad] *)
END_VAR
VAR_OUTPUT
    lrBoom   : LREAL;   (* strokes [m] *)
    lrArm    : LREAL;
    lrBucket : LREAL;
END_VAR
VAR
    lrWx, lrWz, lrD     : LREAL;
    lrPhi1, lrTheta2    : LREAL;
    lrPsi, lrKx, lrKz   : LREAL;
    lrDx, lrDz, lrNK    : LREAL;
    lrP, lrH, lrHx, lrHz : LREAL;
END_VAR

F_InverseKin := FALSE;
lrBoom := 0.0;
lrArm := 0.0;
lrBucket := 0.0;

(* Bucket pivot, seen from the boom pivot *)
lrWx := lrTipX - GVL_Par.L_BUCKET * COS(lrPhi) - GVL_Par.PIVOT_X;
lrWz := lrTipZ - GVL_Par.L_BUCKET * SIN(lrPhi) - GVL_Par.PIVOT_Z;
lrD  := SQRT(lrWx * lrWx + lrWz * lrWz);
IF (lrD > GVL_Par.L_BOOM + GVL_Par.L_ARM - 0.02) OR (lrD < GVL_Par.L_BOOM - GVL_Par.L_ARM + 0.02) THEN
    RETURN;
END_IF;

(* Boom and arm form a triangle with that point, arm hanging below the boom *)
lrTheta2 := F_CosRule(GVL_Par.L_BOOM, GVL_Par.L_ARM, lrD) - GVL_Par.PI;
lrPhi1   := F_Atan2(lrWz, lrWx) + F_CosRule(GVL_Par.L_BOOM, lrD, GVL_Par.L_ARM);
lrBoom := SQRT(GVL_Par.BOOM_A * GVL_Par.BOOM_A + GVL_Par.BOOM_B * GVL_Par.BOOM_B
        - 2.0 * GVL_Par.BOOM_A * GVL_Par.BOOM_B * COS(lrPhi1 + GVL_Par.BOOM_OFF)) - GVL_Par.BOOM_L0;
lrArm  := SQRT(GVL_Par.ARM_A * GVL_Par.ARM_A + GVL_Par.ARM_B * GVL_Par.ARM_B
        - 2.0 * GVL_Par.ARM_A * GVL_Par.ARM_B * COS(GVL_Par.ARM_OFF - lrTheta2)) - GVL_Par.ARM_L0;

(* Bucket linkage, worked backwards from the bucket pin to the cylinder *)
lrPsi := lrPhi - lrPhi1 - lrTheta2 + GVL_Par.BKT_PINANG;
lrKx  := GVL_Par.BKT_PIN * COS(lrPsi);
lrKz  := GVL_Par.BKT_PIN * SIN(lrPsi);
lrDx  := lrKx - GVL_Par.BKT_NX;
lrDz  := lrKz;
lrNK  := SQRT(lrDx * lrDx + lrDz * lrDz);
IF lrNK < 0.05 THEN
    RETURN;
END_IF;
lrP := (GVL_Par.BKT_ROCKER * GVL_Par.BKT_ROCKER - GVL_Par.BKT_LINK * GVL_Par.BKT_LINK + lrNK * lrNK) / (2.0 * lrNK);
lrH := GVL_Par.BKT_ROCKER * GVL_Par.BKT_ROCKER - lrP * lrP;
IF lrH <= 0.0 THEN
    RETURN;
END_IF;
lrH  := SQRT(lrH);
lrHx := GVL_Par.BKT_NX + (lrP * lrDx - lrH * lrDz) / lrNK;
lrHz := (lrP * lrDz + lrH * lrDx) / lrNK;
lrBucket := SQRT((lrHx - GVL_Par.BKT_GX) * (lrHx - GVL_Par.BKT_GX) + (lrHz - GVL_Par.BKT_GZ) * (lrHz - GVL_Par.BKT_GZ)) - GVL_Par.BKT_L0;

(* Reachable only if every cylinder stays inside its stroke *)
F_InverseKin := (lrBoom   > 0.02) AND (lrBoom   < GVL_Par.AXIS[1].lrStroke - 0.02)
            AND (lrArm    > 0.02) AND (lrArm    < GVL_Par.AXIS[2].lrStroke - 0.02)
            AND (lrBucket > 0.02) AND (lrBucket < GVL_Par.AXIS[3].lrStroke - 0.02);
END_FUNCTION
