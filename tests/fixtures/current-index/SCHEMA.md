# Synthetic schema fixture

Synthetic test input for `tests/build-current-index.test.mjs`. It is not a copy
of the Hugging Face SCHEMA.md; it only declares, in backticks, the values the
fixture rows use.

| Field | Declared values |
| --- | --- |
| `recording_mode` | `time_lapse` |
| `acquisition_protocol_version` | `standard-2025-07-13`, `standard-2026-08-27` |
| `recording_start_basis` | `device_filename_interpreted_in_declared_timezone`, `not_in_timing_snapshot`, `unknown` |
| `finish_label_scope` | `complete_drawing_or_group`, `historical_scope_unspecified`, `unknown` |
