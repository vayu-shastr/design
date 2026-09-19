# E-K75 Workbench engineering governance

## Baseline rule
For this application **VELOXIS Rev 5.3.9 Candidate E-K75 is datum zero**. The shifted DT/HT junction is already part of that baseline. UI junction deltas are measured from E-K75, not from Rev 5.3.8.

## Source-repository distinction
The VEDM repository currently still records Rev 5.3.8 as formal controlling geometry and Rev 5.3.9 as development. This workbench does not rewrite or erase that history. It records the user's 19 Sep 2026 directive as the workbench baseline decision while keeping source provenance visible.

## State chain
GEOMETRY → CAD → CLEARANCE → MESH → FEA → PLY STRESS → FAILURE → LAMINATE.

Any upstream edit marks all downstream evidence STALE. A coloured stress/failure plot must never survive a geometry change as though it were still valid.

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
