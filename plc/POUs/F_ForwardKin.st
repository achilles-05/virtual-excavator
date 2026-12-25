(* Bucket tip position and bucket angle from the three cylinder strokes *)
FUNCTION F_ForwardKin : BOOL
VAR_INPUT
    lrBoom   : LREAL;   (* strokes [m] *)
    lrArm    : LREAL;
    lrBucket : LREAL;
END_VAR
VAR_OUTPUT
    lrTipX   : LREAL;
    lrTipZ   : LREAL;
    lrPhi    : LREAL;   (* bucket angle to the horizontal [rad] *)
    lrWristZ : LREAL;   (* height of the bucket pivot [m] *)
END_VAR
VAR
    lrPhi1, lrPhi2 : LREAL;
    lrGN, lrDir    : LREAL;
    lrHx, lrHz, lrQH : LREAL;
END_VAR

(* Boom and arm: each cylinder is one side of a triangle *)
lrPhi1 := F_CosRule(GVL_Par.BOOM_A, GVL_Par.BOOM_B, GVL_Par.BOOM_L0 + lrBoom) - GVL_Par.BOOM_OFF;
lrPhi2 := lrPhi1 + GVL_Par.ARM_OFF - F_CosRule(GVL_Par.ARM_A, GVL_Par.ARM_B, GVL_Par.ARM_L0 + lrArm);

(* Bucket: the cylinder turns the rocker, the rocker pushes the link, the link turns the bucket *)
lrGN  := SQRT((GVL_Par.BKT_GX - GVL_Par.BKT_NX) * (GVL_Par.BKT_GX - GVL_Par.BKT_NX) + GVL_Par.BKT_GZ * GVL_Par.BKT_GZ);
lrDir := F_Atan2(GVL_Par.BKT_GZ, GVL_Par.BKT_GX - GVL_Par.BKT_NX)
       - F_CosRule(lrGN, GVL_Par.BKT_ROCKER, GVL_Par.BKT_L0 + lrBucket);
lrHx  := GVL_Par.BKT_NX + GVL_Par.BKT_ROCKER * COS(lrDir);
lrHz  := GVL_Par.BKT_ROCKER * SIN(lrDir);
lrQH  := SQRT(lrHx * lrHx + lrHz * lrHz);
lrPhi := lrPhi2 + F_Atan2(lrHz, lrHx) - F_CosRule(lrQH, GVL_Par.BKT_PIN, GVL_Par.BKT_LINK) - GVL_Par.BKT_PINANG;

lrWristZ := GVL_Par.PIVOT_Z + GVL_Par.L_BOOM * SIN(lrPhi1) + GVL_Par.L_ARM * SIN(lrPhi2);
lrTipX   := GVL_Par.PIVOT_X + GVL_Par.L_BOOM * COS(lrPhi1) + GVL_Par.L_ARM * COS(lrPhi2) + GVL_Par.L_BUCKET * COS(lrPhi);
lrTipZ   := lrWristZ + GVL_Par.L_BUCKET * SIN(lrPhi);
F_ForwardKin := TRUE;
END_FUNCTION
