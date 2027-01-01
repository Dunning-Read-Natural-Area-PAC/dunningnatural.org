#!/usr/bin/env bash
# Rebuild the data behind /map and /tour from the QGIS project.
# Only needed when the survey, boundary or terrain changes; the outputs are committed.
#
# Usage: ./scripts/build_map_data.sh "/path/to/unzipped/DRNA mapping" [osm-extract.json]
#        ./scripts/build_map_data.sh --aerials   (1939 and 1961 photos, from ArcGIS Online)
#
# Uses the Python bundled with QGIS (it ships with GDAL, numpy and scipy).
set -euo pipefail

QGIS="${QGIS_APP:-/Applications/QGIS-LTR.app}/Contents"

export PYTHONHOME="$QGIS/Frameworks"
export PROJ_DATA="$QGIS/Resources/qgis/proj"
export GDAL_DATA="$QGIS/Resources/qgis/gdal"

exec "$QGIS/MacOS/python3.12" "$(dirname "$0")/build_map_data.py" "$@"
