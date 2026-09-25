# E-K75 Workbench engineering governance

## Baseline rule
For this application **VELOXIS Rev 5.3.9 Candidate E-K75 is datum zero**. The shifted DT/HT junction is already part of that baseline. UI junction deltas are measured from E-K75, not from Rev 5.3.8.

## Source-repository distinction
The VEDM repository currently still records Rev 5.3.8 as formal controlling geometry and Rev 5.3.9 as development. This workbench does not rewrite or erase that history. It records the user's 19 Sep 2026 directive as the workbench baseline decision while keeping source provenance visible.

## State chain
GEOMETRY → CAD → CLEARANCE → MESH → FEA → PLY STRESS → FAILURE → LAMINATE → MANUFACTURING → VALIDATION.

Any upstream edit marks all downstream evidence STALE. A coloured stress/failure plot, manufacturing disposition, or validation state must never survive a geometry change as though it were still valid.

## Integrated engineering suite

The workbench software-side scope now includes:

1. parametric component assembly envelopes;
2. shape-aware interference screening with controlled-CAD closure gates;
3. 3D steered-wheel toe-overlap sweep;
4. editable Ply Book;
5. CAD ↔ FEA ↔ ply/test trace graph;
6. localhost Siemens/NX/Simcenter bridge contract;
7. governed CFD case/result contract;
8. manufacturing process plan;
9. QC/NDT execution register;
10. physical validation matrix and FEA/test correlation structure;
11. ply-area/density frame-mass model;
12. component/BOM mass roll-up;
13. imported revision snapshot diff with 3D ghost overlay;
14. immutable VYNDI OS engineering-evidence synchronization;
15. evidence-completeness / release-readiness review gate.

The software may prepare, ingest, compare and trace engineering evidence. It must not invent native solver results, supplier properties, NDT outcomes or physical-test results. Production release remains a human-controlled decision.

## Composite rules
- CLT requires complete orthotropic stiffness data.
- Tsai-Wu requires Xt/Xc/Yt/Yc/S and explicit F12 with recorded basis.
- VEDM synthetic Tsai-Wu data are verification-only, never design allowables.
- Hashin 2D is provided as a development criterion.
- Puck remains blocked until the controlled parameter convention and independent verification are available.
- Human approval is required to approve design, supersede VEDM authority, declare compliance, or release production configuration.

## Local CAD bridge
The current Fusion add-in exposes:
- GET /health
- POST /command
- run_r539_ek75_candidate
- ek75_cad_audit_v061
- export_step

Vite proxies /vayu-bridge to 127.0.0.1:8792 so browser CORS does not weaken the local bridge. The bearer token is entered at runtime and is not committed to Git.


## Toray supplier-material authority

The workbench recognises the following Toray Advanced Composites manufacturer sources:

- Datasheets: `https://www.toraytac.com/resources/datasheets`
- Calculators: `https://www.toraytac.com/resources/Calculators`

The datasheet source is the preferred authority for commercial prepreg/material-system identity and published supplier properties. Calculator outputs are supporting engineering evidence only; they shall be traceable to the selected material datasheet/reference and shall not be treated as a substitute for laminate allowables, FEA/test correlation, coupon/subcomponent validation, or production release.
