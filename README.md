# VYNDI · VAEA Engineering Workbench

## Offline Windows icon and Analysis Studio

The desktop icon runs a Node local server that forwards only the known Fusion v0.6.1 CAD commands to the loopback add-in. It reads `%LOCALAPPDATA%\\VAYU\\EngineeringCopilot_v061\\bridge_config.json` on the Windows computer, supplies the bearer token server-side, and never saves it in the browser. Start Fusion with the protected design and add-in, then use **Local CAD Bridge → Health → Regenerate current variant**. The workbench requires the development CAD audit to pass and still needs a matching exported STEP loaded into the viewer. This known command is restricted to controlled E-K75 Size M; custom profile/datum/size geometry is blocked until the add-in contract supports those inputs. The Python-only offline fallback displays the workbench but cannot connect to Fusion. A FreeCAD bridge contract is not present in this repository, so existing FreeCAD workflows can continue through STEP import.

Build with `npm run package:offline`. Copy the controlled Size-M STEP into `public/cad/` before building if the offline package should auto-load it. Extract `offline-package` to a permanent folder on Windows and double-click **Install Desktop Icon.vbs** once. The installed **Vayu Engineering Workbench** desktop icon launches the local server and browser on the first free port between 8793 and 8803, or reuses the running workbench. Node.js or Python 3 must be installed; no PowerShell command needs to be entered. Reinstall the icon if the folder is moved.

The full-screen **Analysis Studio** keeps the viewer uncluttered. Its FEA/CFD/NDT pages summarize existing integrated workstreams and outline the additional solver or inspection evidence needed. The Failure page reuses the workbench's existing Tsai–Wu and Hashin engines. It imports ply-local stresses (MPa), approved material strengths and F12, and shows the worst imported region, ply, element, failure indices, utilization gauge and adjustment direction. The import must match configuration, size, CAD filename and STEP SHA-256. A 0.80 index is a review target, and 1.00 is the model's initiation threshold; neither constitutes physical validation or an optimum. A 3D hotspot requires a verified solver mesh-to-STEP map.

Private engineering workbench of **Vāyú Shastr Pvt Ltd** for the VYNDI carbon bicycle programme. The active frame geometry is **Rev 5.3.9 E-K75** and **Rev 5.4 FK75** is the preferred fork/front-end development freeze.

- Active workbench development baseline: **Rev 5.4 FK75 — preferred VAEA fork/front-end development freeze**
- Controlling frame-geometry authority: **Rev 5.3.9 E-K75**
- E-K75 DT/HT junction remains **+8 mm** and is not raised further by FK75.
- FK75 crown development basis: λ0.75; 42 × 24 mm retained section; 2.203 mm working crown laminate; native solver/physical gates remain open.
- Status: **DEVELOPMENT / NOT RELEASED**
- VEDM remains the controlled source repository; this workbench records source provenance and never silently rewrites VEDM authority.
- Legacy `VELOXIS_*` controlled filenames are retained where changing them would break engineering traceability; product/UI identity is Vāyú Shastr / VYNDI.
- VYNDI OS patterns may be reused for snapshots, audit lineage, evidence and gates, but VYNDI is not engineering design authority.

Development work is performed on a branch and merged only after test/evidence review.

- [Rev 5.4 FK75 engineering closure HTML](docs/VELOXIS_VEDM_Rev5.4_FK75_VAEA_Engineering_Closure_2026-09-20.html) — mirrored reference; VEDM repo remains design authority.

## Frame/fork/seatpost STEP authority

The viewport treats the matching **frame + fork + seatpost STEP assembly** as the monocoque visual authority. The cyan parametric model is a selectable development overlay; it is not represented as a closed production B-rep.

For automatic local/offline loading, copy the controlled Size-M file to:

`public/cad/VELOXIS_R539_EK75_M_R4_POLISHED_VISUAL_FRAMESET.step`

The same file can always be selected with **Load frame/fork/seatpost STEP**. Once imported, the STEP is rendered as the primary solid and only the selected development member is highlighted. The loader aligns the assembly to the live rear/front axle datum without scaling the CAD.

XS, S, L and XL regenerate their own stack, reach, head tube, seat tube, wheelbase, fork and stay datums. Until matching all-size STEP bodies exist, those sizes remain clearly identified as generated development geometry; the Size-M STEP is never stretched and called exact CAD.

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


## Multi-station 3D tube loft

The VAEA tube designer now includes a development-only 3D loft for the K75 down-tube outer surface.

### Capabilities
- Builds the tube between the live BB and DT/HT junction datums.
- Uses the controlled K75 section-morph stations as section controls.
- Resamples each closed section radially so different profile families can share a consistent ring topology.
- Supports longitudinal LINEAR, C1 and C2 section interpolation.
- Supports optional end twist for development studies.
- Can inject the currently designed section at the selected station as a traceable development override.
- Displays the loft as a separate selectable Three.js surface with optional wireframe.
- Exports OBJ, ASCII STL and traceable JSON mesh data.
- Reports path length, ring/triangle counts, approximate outer surface area and section-area envelope.

### Continuity boundary
C1/C2 describe the parametric interpolation used to morph discretized section rings. They are useful development smoothness controls but are **not** a CATIA/NX-style certified G1/G2 NURBS/B-rep continuity result. `cadContinuityCertified` therefore remains false until a native CAD kernel validates the regenerated surface.

### Governance
- The controlled K75 station set remains unchanged unless the user explicitly injects a development section.
- Custom twist, current-section injection or non-default interpolation cannot be treated as a matching controlled STEP.
- The local CAD bridge remains limited to the existing controlled K75 contract; unsupported loft geometry is blocked rather than silently substituted.


## Datum Studio + VAEA DSS+ architecture

The workbench now supports direct development editing of major frame datums without silently changing controlled VEDM authority.

### Editable datums
- Rear axle
- Front axle
- BB centre
- Seat-tube top
- Head-tube top
- Head-tube lower
- DSS+ seatstay attachment
- Fork development control

Each datum accepts local X/Y/Z offsets. Datums are also rendered as clickable 3D markers in the live viewport. Any non-zero datum offset is a development override and invalidates downstream CAD / clearance / mesh / FEA / ply-stress / failure / laminate evidence.

### DSS+ dropped seatstay
The seatstay surface now terminates at a dedicated seatstay-attachment datum rather than always using the seat-tube top. The drop is defined along the live seat-tube axis.

The current VEDM baseline does not contain a frozen DSS+ drop dimension, so:
- 0 mm remains the neutral/unfrozen baseline.
- Any positive drop is explicitly DEVELOPMENT / UNFROZEN.
- The local CAD bridge blocks DSS+ development overrides until its command contract explicitly supports them.

### VAEA development architecture map
- DT: controlled K75 / KVF family, approximately 3.5:1 at the governing K75 station.
- TT: 3.2:1 aero development surface.
- ST: 3.0:1 KVF development surface.
- DSS+: dropped-seatstay development architecture.

Only the controlled K75 down-tube station family is treated as controlled surface authority in this workbench. TT, ST and DSS+ remain development surfaces pending separate VEDM freeze.

## Integrated engineering suite — 15 workstreams

The workbench now carries a modular development environment for component assembly, interference/toe-overlap screening, Ply Book + CLT, CAD/FEA/ply traceability, Simcenter/CFD case exchange, manufacturing, QC/NDT, physical validation, frame/BOM mass, revision ghost-diff, VYNDI OS evidence sync and release-readiness review.

Important boundaries:

- parametric component and live-frame envelopes are development screening geometry; controlled supplier/STEP CAD closes release clearances;
- Simcenter/NX and CFD execution only occurs through a configured localhost native runner;
- missing material allowables remain missing; no fibre data are promoted into laminate allowables;
- QC/NDT and physical-test results must be entered or imported as evidence;
- VYNDI OS evidence sync is append-only and cannot auto-release Engineering authority.

See [Engineering governance](docs/ENGINEERING_GOVERNANCE.md) and [Simcenter bridge contract](docs/SIMCENTER_BRIDGE_CONTRACT.md).


## 15-workstream software closure

The software workflow for the 15 requested engineering workstreams is now implemented end-to-end. This means the workbench can create, import, validate, persist, compare, gate and export the relevant engineering records. It does **not** mean the external engineering evidence has been fabricated or that the product is released.

Software-closed workstreams:

1. parametric component assembly;
2. interference screening;
3. toe-overlap sweep;
4. Ply Book / laminate workflow;
5. CAD ↔ ply ↔ FEA traceability;
6. Simcenter/NX case preparation, run bridge and result ingestion;
7. CFD case and result ingestion;
8. manufacturing-stage control;
9. QC/NDT records;
10. physical-validation matrix;
11. frame mass roll-up;
12. BOM mass control;
13. revision snapshot/diff/ghost overlay;
14. VYNDI OS evidence packet synchronization with verified receipt;
15. release-readiness orchestration.

Additional closure controls:

- exact controlled STEP authority is enforced by size through `config/cad-authority.json`;
- supplier material cards are qualified without inventing missing values;
- workbench state is locally persisted and can be exported/imported as a governed workspace JSON;
- manufacturing, QC/NDT and validation PASS states require evidence references;
- the 15-workstream closure matrix explicitly separates **SOFTWARE CLOSED** from **ENGINEERING EVIDENCE OPEN**;
- no solver, material, CAD, NDT or physical-test gate is auto-passed without supporting evidence.

Open external evidence remains visible as an engineering gate. Current repository status therefore remains **DEVELOPMENT / NOT RELEASED**.
