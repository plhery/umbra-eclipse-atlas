"""
Where the sea is in just when the Sun goes, for every eclipse with a map of its own.

Eclipses come at new moon, so the tide is always a big one, but whether the water is in or out at that hour is
different on every coast. EOT20 (DGFI-TUM, CC BY 4.0) knows, on a grid of an eighth of a degree: its harmonic
constituents are added up here for the minute of the eclipse.

Usage, with numpy and h5py, between the two halves of data/tides.ts:
python3 data/tides.py <ocean_tides folder of https://doi.org/10.17882/79489> when.json > high.json
--all prints every coast instead: date, latitude, longitude, metres above the mean at that hour, that day's highest
and lowest.
"""
import glob
import json
import math
import os
import sys

import h5py
import numpy as np

# Degrees per hour, and the astronomical argument in cycles of: mean solar time T, Moon s, Sun h, perigee p,
# N' (minus the node), Sun's perigee p1, then a constant in degrees (Doodson, 1921; Schureman, 1958).
TERMS = {
    "M2": (2, -2, 2, 0, 0, 0, 0),
    "S2": (2, 0, 0, 0, 0, 0, 0),
    "N2": (2, -3, 2, 1, 0, 0, 0),
    "K2": (2, 0, 2, 0, 0, 0, 0),
    "2N2": (2, -4, 2, 2, 0, 0, 0),
    "T2": (2, 0, -1, 0, 0, 1, 0),
    "K1": (1, 0, 1, 0, 0, 0, -90),
    "O1": (1, -2, 1, 0, 0, 0, 90),
    "P1": (1, 0, -1, 0, 0, 0, 90),
    "Q1": (1, -3, 1, 1, 0, 0, 90),
    "J1": (1, 1, 1, -1, 0, 0, -90),
    "M4": (4, -4, 4, 0, 0, 0, 0),
    "MF": (0, 2, 0, 0, 0, 0, 0),
    "MM": (0, 1, 0, -1, 0, 0, 0),
}

# Metres above the mean level that take a good part of a beach.
HIGH = 1


def moon(t):
    """Mean longitudes in degrees at a unix time: Moon, Sun, Moon's perigee, Moon's node, Sun's perigee (Meeus)."""
    c = (t / 86400 + 2440587.5 - 2451545) / 36525
    return (
        218.3164477 + 481267.88123421 * c,
        280.46646 + 36000.76983 * c,
        83.3532465 + 4069.0137287 * c,
        125.04452 - 1934.136261 * c,
        282.93735 + 1.71953 * c,
    )


def node(name, n):
    """The Moon's path tilts over 18.6 years: how much stronger (f) and later (u, degrees) that makes each part."""
    n = math.radians(n)
    s, c = math.sin(n), math.cos(n)
    if name in ("M2", "N2", "2N2"):
        return 1 - 0.037 * c, -2.1 * s
    if name == "K2":
        return 1.024 + 0.286 * c, -17.7 * s
    if name in ("K1", "J1"):
        return 1.006 + 0.115 * c, -8.9 * s
    if name in ("O1", "Q1"):
        return 1.009 + 0.187 * c, 10.8 * s
    if name == "M4":
        return (1 - 0.037 * c) ** 2, -4.2 * s
    if name == "MF":
        return 1.043 + 0.414 * c, -23.7 * s
    return 1, 0


def level(parts, t):
    """Metres above the mean at a unix time, from {name: (amplitude in m, phase in degrees)}."""
    s, h, p, n, p1 = moon(t)
    # Mean solar time counted from midnight at Greenwich.
    clock = (t % 86400) / 240
    z = 0
    for name, (amplitude, phase) in parts.items():
        a, b, c, d, _, e, k = TERMS[name]
        f, u = node(name, n)
        v = a * (clock + 180) + b * s + c * h + d * p + e * p1 + k
        z += f * amplitude * math.cos(math.radians(v + u - phase))
    return z


def nearest(sea, i, j, reach=2):
    """The nearest cell with sea, for a cell with a coast: with land within one cell and water within two."""
    tall, wide = sea.shape
    # The last column is the first one again.
    around = [(a, b, i + a, (j + b) % (wide - 1)) for a in range(-reach, reach + 1) for b in range(-reach, reach + 1)]
    around = [(math.hypot(a, b), y, x) for a, b, y, x in around if 0 <= y < tall]
    if all(sea[y, x] for far, y, x in around if far < 1.5):
        return None
    return min(((far, y, x) for far, y, x in around if sea[y, x]), default=None)


def main(folder, when, everything):
    grids = {}
    for path in glob.glob(os.path.join(folder, "**", "*.nc"), recursive=True):
        name = os.path.basename(path).split("_")[0].upper()
        if name in TERMS:
            grids[name] = h5py.File(path)
    assert len(grids) == len(TERMS), sorted(set(TERMS) - set(grids))
    whole = {k: (g["amplitude"][:], g["phase"][:]) for k, g in grids.items()}
    assert whole["M2"][0].shape == (180 * 8 + 1, 360 * 8 + 1) and grids["M2"]["lat"][0] == -90
    # Centimetres in the files, and nought on land.
    sea = np.all([a > 0 for a, _ in whole.values()], axis=0)
    out = {}
    for eclipse in when:
        high = []
        for row, column, t in eclipse["cells"]:
            hit = nearest(sea, row + 90 * 8, column % (360 * 8))
            if not hit:
                continue
            _, y, x = hit
            parts = {k: (float(a[y, x]) / 100, float(p[y, x])) for k, (a, p) in whole.items()}
            now, day = level(parts, t), [level(parts, t + m * 600) for m in range(-75, 76)]
            if everything:
                print(eclipse["date"], row / 8, column / 8, *(round(z, 2) for z in (now, max(day), min(day))))
            # A metre above the middle, and nearly as far in as it gets that day.
            if now >= HIGH and (now - min(day)) / (max(day) - min(day)) >= 0.75:
                high.append([row, column])
        out[eclipse["date"]] = high
    if not everything:
        print(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    main(sys.argv[1], json.load(open(sys.argv[2])), "--all" in sys.argv)
