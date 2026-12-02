"""Summarize a CSV of foreground render timestamps using only the standard library."""

import argparse
import csv
import json
import math
from pathlib import Path


def read_intervals(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not reader.fieldnames or "timestamp_ms" not in reader.fieldnames:
            raise ValueError("CSV needs a timestamp_ms column")

        previous = None
        intervals = []
        for row in reader:
            try:
                timestamp = float(row["timestamp_ms"])
            except (TypeError, ValueError):
                raise ValueError(f"Invalid timestamp at CSV line {reader.line_num}") from None
            if not math.isfinite(timestamp):
                raise ValueError(f"Non-finite timestamp at CSV line {reader.line_num}")
            if previous is not None:
                if timestamp <= previous:
                    raise ValueError(f"Timestamps must increase at CSV line {reader.line_num}")
                intervals.append(timestamp - previous)
            previous = timestamp

    if not intervals:
        raise ValueError("Capture at least two rendered frames")
    return intervals


def summarize(intervals, target_fps):
    ordered = sorted(intervals)
    count = len(ordered)
    budget = 1000 / target_fps
    # Nearest-rank percentiles keep stalls in short captures visible.
    return {
        "intervals": count,
        "target_fps": target_fps,
        "frame_budget_ms": round(budget, 3),
        "effective_fps": round(1000 * count / sum(intervals), 2),
        "p50_ms": round(ordered[math.ceil(0.50 * count) - 1], 3),
        "p95_ms": round(ordered[math.ceil(0.95 * count) - 1], 3),
        "p99_ms": round(ordered[math.ceil(0.99 * count) - 1], 3),
        "worst_ms": round(ordered[-1], 3),
        "intervals_over_1_5x_budget": sum(value > 1.5 * budget for value in intervals),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_path", type=Path)
    parser.add_argument("--target-fps", type=float, default=60)
    args = parser.parse_args()
    if not math.isfinite(args.target_fps) or args.target_fps <= 0:
        parser.error("--target-fps must be positive and finite")
    try:
        intervals = read_intervals(args.csv_path)
    except (OSError, ValueError, csv.Error) as exc:
        parser.error(str(exc))
    print(json.dumps(summarize(intervals, args.target_fps), indent=2))


if __name__ == "__main__":
    main()
