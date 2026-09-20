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
