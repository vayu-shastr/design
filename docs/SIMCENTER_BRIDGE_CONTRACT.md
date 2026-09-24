# VYNDI Simcenter / NX bridge contract

The engineering workbench never claims a native structural or CFD solve on its own.

Run the local bridge:

```powershell
$env:VYNDI_SIMCENTER_TOKEN="choose-a-local-secret"
$env:VYNDI_SIMCENTER_RUNNER="C:\\path\\to\\approved-simcenter-runner.exe"
npm.cmd run bridge:simcenter
```

The workbench uses `http://127.0.0.1:8794`.

## Endpoints

- `GET /health`
- `POST /cases` — stores the governed case manifest
- `POST /cases/:id/run` — invokes the configured native runner
- `GET /cases/:id/result` — returns result JSON only when the runner produced it

The runner receives exactly two arguments:

1. absolute case-manifest path;
2. absolute result-output path.

If `VYNDI_SIMCENTER_RUNNER` is not configured, execution is blocked with HTTP 409. This is intentional. The bridge does not substitute synthetic FEA/CFD values.

CORS is limited to the local Vite workbench origins on port 8793. A bearer token is enforced when `VYNDI_SIMCENTER_TOKEN` is set.
