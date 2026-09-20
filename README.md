# VELOXIS Engineering Workbench

Private engineering workbench for **VELOXIS Rev 5.4 FK75**, derived from the controlling **Rev 5.3.9 Candidate E-K75** frame geometry.

- Active workbench development baseline: **Rev 5.4 FK75 — preferred VAEA fork/front-end development freeze**
- Controlling frame-geometry authority: **Rev 5.3.9 E-K75**
- E-K75 DT/HT junction remains **+8 mm** and is not raised further by FK75.
- FK75 crown development basis: λ0.75; 42 × 24 mm retained section; 2.203 mm working crown laminate; native solver/physical gates remain open.
- Status: **DEVELOPMENT / NOT RELEASED**
- VEDM remains the controlled source repository; this workbench records source provenance and never silently rewrites VEDM authority.
- VYNDI OS patterns may be reused for snapshots, audit lineage, evidence and gates, but VYNDI is not engineering design authority.

Development work is performed on a branch and merged only after test/evidence review.

- [Rev 5.4 FK75 engineering closure HTML](docs/VELOXIS_VEDM_Rev5.4_FK75_VAEA_Engineering_Closure_2026-09-20.html) — mirrored reference; VEDM repo remains design authority.

## One-command E-K75 CAD closure

The workbench now contains a fail-hard local closure harness:

```powershell
npm run close:cad
```

It reads the v0.6.1 bridge configuration from:

`%LOCALAPPDATA%\VAYU\EngineeringCopilot_v061\bridge_config.json`

so the actual selected localhost port and bearer token are used without copying secrets into the repository. The harness:

1. checks bridge health/status;
2. sets DEVELOP mode;
3. runs `run_r539_ek75_candidate`;
4. runs `ek75_cad_audit_v061` and blocks export unless the development audit passes;
5. exports the exact frame component `VELOXIS_R539_CANDIDATE_E_K75_M`;
6. exports fork component `R539_EK75_M_FORK_DEV`;
7. imports both STEP files through OpenCascade (`occt-import-js`);
8. hashes the STEP artifacts and writes a JSON evidence record under `evidence/`.

A passing Size-M closure remains **development evidence only**. It does not close all-size CAD, FEA, laminate, manufacturing, prototype or production-release gates.


## Kamm-tail aerofoil tube designer

The workbench now includes a development-only parametric Kamm-tail section designer for VAEA/K75 tube development.

- Symmetric NACA 00xx parent thickness law with a closed trailing-edge parent.
- User controls for retained chord, maximum thickness and retained-chord ratio `λ`.
- The controlled K75 baseline is reproduced by 62 mm retained chord, 17.7 mm maximum thickness and `λ = 0.75`, yielding an 82.6667 mm parent chord and approximately 9.21 mm blunt-tail thickness.
- Current DT station envelopes can be loaded into the designer without overwriting controlled VEDM authority.
- Exports: closed-profile DXF polyline, CSV coordinates and traceable JSON.
- Any custom Kamm section invalidates downstream CAD/clearance/mesh/FEA state.
- The existing local CAD bridge is intentionally blocked for custom Kamm overrides until its regeneration contract accepts the custom profile. This prevents an exported baseline CAD model from being misrepresented as the edited tube section.
- The designer is a geometric development tool; aerodynamic release still requires CFD and physical validation.


## VAEA Premium Tube Shape Designer

The workbench now includes a broader section-development environment above the original Kamm-tail tool.

### Profile families
- Kamm-tail / symmetric NACA parent with truncation ratio λ
- Ellipse
- Superellipse with adjustable exponent
- Section rotation about centroid

### Engineering outputs
- Closed section coordinates and envelope
- Area, perimeter and centroid
- Centroidal Ix, Iy and Ixy
- Principal second moments and principal-axis angle
- Geometric polar moment Ix + Iy
- Preliminary thin-wall uniform wall-area and mass-per-metre estimate
- A/B profile comparison with percentage deltas
- Controlled K75 station sweep export
- DXF, SVG, CSV and traceable JSON exports

### Governance
- Controlled K75 station geometry remains the only profile accepted by the existing CAD regeneration bridge.
- Any custom family, rotation, chord, thickness or λ change is a development override and invalidates downstream CAD/clearance/mesh/FEA/ply-stress/failure/laminate state.
- Section moments are geometric properties only; they are not substitutes for composite CLT/ABD stiffness.
- The wall/mass estimate assumes a uniform thin wall and is not ply-book mass authority.
- Aerodynamic drag, yaw response and separation remain explicitly UNSOLVED until CFD or physical validation is linked.
