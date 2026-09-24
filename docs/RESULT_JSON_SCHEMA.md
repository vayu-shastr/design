# 3D scalar result JSON

The viewer will colour a real imported STEP mesh only when a result file explicitly maps scalar values to the imported mesh vertices.

Example:

```json
{
  "field": "tsai_wu_FI",
  "source": {
    "configuration": "R539-EK75",
    "geometry_fingerprint": "sha256:...",
    "mesh_fingerprint": "sha256:...",
    "load_case": "LC03_FRONT_BRAKING",
    "material_revision": "..."
  },
  "min": 0.0,
  "max": 1.2,
  "meshes": [
    {"meshIndex": 0, "values": [0.11,0.12,0.15]}
  ]
}
```

The `values` count must equal the vertex count of that STEP-import mesh. A geometry edit invalidates this file's applicability even if the JSON can still be opened.

No demonstration heatmap should be labelled FEA/Tsai-Wu unless this lineage is present.


## Workbench stress-map workflow

A coloured FEA/stress map is shown only when all of the following are true:

1. The matching controlled frameset STEP is loaded and CAD status is `SOLVED`.
2. The result JSON contains a supported scalar field and explicit solver lineage.
3. `source.configuration` matches the active governed configuration (`R539-EK75`).
4. `source.geometry_fingerprint`, `source.mesh_fingerprint`, and `source.load_case` are present.
5. Stress/failure/stiffness fields also carry `source.material_revision`.
6. Each result-mesh `values` array has exactly the same number of entries as the corresponding imported STEP mesh vertices.

When accepted, the workbench:

- switches the centre viewport into **FEA / scalar result** mode,
- hides live-development overlays so they do not mask the solved mesh,
- colours the actual imported STEP mesh using the blue → cyan → green → yellow → red scalar ramp,
- displays a vertical min/max legend with the result field and load case,
- stores the loaded field in the right-side result matrix so loaded fields can be clicked to reactivate their map.

Supported result-card field aliases include:

- `sigma1` / `σ1`
- `sigma2` / `σ2`
- `tau12` / `τ12`
- `tsai_wu_FI` / failure index
- `displacement`
- `stiffness`

`von_mises` can also be mapped in the centre viewport even though it does not occupy one of the six laminate result cards.

The workbench does not synthesize solver values. Simcenter/NX or another trusted solver must produce the scalar arrays and provenance.
