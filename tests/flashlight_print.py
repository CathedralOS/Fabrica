"""Check a flashlight print independently of the 3MF writer and preview."""

import argparse
from collections import Counter
from math import atan2, dist, hypot, isclose, isfinite, sin, tau
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile


CORE = "{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}"
MODEL = "http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"
SIDES = 96
STEP = tau / SIDES
CHORD = 0.01
ERROR = 0.12
EPS = 0.000002  # Coordinates are rounded to six decimal places in mm.


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def package(path):
    with ZipFile(path) as archive:
        check(archive.testzip() is None, "3MF checksum failure")
        check(len(set(archive.namelist())) == len(archive.namelist()), "Duplicate ZIP part")
        rels = ET.fromstring(archive.read("_rels/.rels"))
        relationship = "{http://schemas.openxmlformats.org/package/2006/relationships}Relationship"
        targets = [r.attrib["Target"] for r in rels.findall(relationship) if r.get("Type") == MODEL]
        check(len(targets) == 1, "Expected one 3MF model relationship")
        target = targets[0].lstrip("/")
        types = ET.fromstring(archive.read("[Content_Types].xml"))
        check(any(t.get("Extension") == "rels" and
                  t.get("ContentType") == "application/vnd.openxmlformats-package.relationships+xml"
                  for t in types), "Missing relationships content type")
        check(any(t.get("ContentType") == "application/vnd.ms-package.3dmanufacturing-3dmodel+xml"
                  and (t.get("Extension") == "model" or t.get("PartName") == "/" + target)
                  for t in types), "Missing model content type")
        root = ET.fromstring(archive.read(target))
    check(root.tag == CORE + "model" and root.get("unit") == "millimeter", "Expected millimeters")
    objects = root.findall(f"{CORE}resources/{CORE}object")
    items = root.findall(f"{CORE}build/{CORE}item")
    check(len(objects) == len(items) == 2, "Expected two objects and two placements")
    resources = {obj.attrib["id"]: obj for obj in objects}
    check(len(resources) == 2 and set(resources) == {item.attrib["objectid"] for item in items},
          "Each object must be placed once")
    for item in items:
        obj = resources[item.attrib["objectid"]]
        transform = list(map(float, item.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0").split()))
        check(len(transform) == 12 and transform[:9] == [1, 0, 0, 0, 1, 0, 0, 0, 1],
              "Expected upright, unscaled print placements")
        mesh = obj.find(CORE + "mesh")
        check(mesh is not None and obj.get("type", "model") == "model", "Expected a printable mesh")
        yield obj.attrib["name"], mesh, transform[9:]


def mesh_geometry(name, mesh, translation, profile):
    vertices = [tuple(float(v.attrib[k]) for k in "xyz")
                for v in mesh.findall(f"{CORE}vertices/{CORE}vertex")]
    faces = [tuple(int(t.attrib[k]) for k in ("v1", "v2", "v3"))
             for t in mesh.findall(f"{CORE}triangles/{CORE}triangle")]
    check(len(vertices) == SIDES * len(profile) and len(faces) == 2 * len(vertices),
          f"{name} tessellation size")

    # Recover the section from actual vertex positions, independent of index
    # order. Each sector must have exactly one vertex on each profile ring.
    rings = [{} for _ in profile]
    labels = []
    for x, y, z in vertices:
        check(all(map(isfinite, (x, y, z))), f"{name} nonfinite vertex")
        section = z, hypot(x, y)
        ring = min(range(len(profile)), key=lambda i: dist(section, profile[i]))
        check(dist(section, profile[ring]) <= EPS, f"{name} unexpected section {section}")
        sector = round(atan2(y, x) / STEP) % SIDES
        check(sector not in rings[ring], f"{name} duplicate sector")
        rings[ring][sector] = x, y
        labels.append((ring, sector))
    for points, (_, radius) in zip(rings, profile):
        for i in range(SIDES):
            x, y = points[i]
            u, v = points[(i + 1) % SIDES]
            midpoint = hypot(x + u, y + v) / 2
            check(abs(radius - midpoint) <= CHORD, f"{name} radial chord error")

    # Each triangle belongs to one profile interval and one angular sector.
    # Opposite directed edge pairs close the surface. The signed volume
    # distinguishes an outward shell from an entirely inverted one.
    edges, patches = Counter(), Counter()
    volume = 0.0
    for a, b, c in faces:
        check(len({a, b, c}) == 3 and 0 <= min(a, b, c) <= max(a, b, c) < len(vertices),
              f"{name} bad triangle indices")
        patch = []
        for indices, count in zip(zip(labels[a], labels[b], labels[c]), (len(profile), SIDES)):
            span = set(indices)
            start = next((i for i in span if (i + 1) % count in span), None)
            check(len(span) == 2 and start is not None, f"{name} triangle crosses a profile step")
            patch.append(start)
        patches[tuple(patch)] += 1
        edges.update(((a, b), (b, c), (c, a)))
        x, y, z = vertices[a]
        u, v, w = vertices[b]
        p, q, r = vertices[c]
        volume += (x * (v*r - w*q) + y * (w*p - u*r) + z * (u*q - v*p)) / 6
    check(len(patches) == len(vertices) and set(patches.values()) == {2}, f"{name} missing patch")
    check(all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items()), f"{name} open or reversed edge")
    # Frustum volume, with the area factor of a regular 96-gon.
    expected = sum((h - z) * (a*a + a*b + b*b) for (z, a), (h, b) in zip(profile, profile[1:] + profile[:1]))
    expected *= SIDES * sin(STEP) / 6
    check(volume > 0 and isclose(volume, expected, rel_tol=1e-6), f"{name} signed volume {volume}")

    bounds = [(min(axis) + shift, max(axis) + shift) for axis, shift in zip(zip(*vertices), translation)]
    check(all(0 <= lo < hi <= limit for (lo, hi), limit in zip(bounds, (80, 40, 120)))
          and bounds[2][0] == 0, f"{name} outside the bed or above it")
    return bounds


def fit(barrel, cap):
    # The cap faces the opposite direction in assembly. Its inner stop
    # seats on the rim of the barrel. Two AA envelopes share the cavity.
    loss = 2 * ERROR + CHORD
    bore = barrel[4][1]
    stem = barrel[3][1]
    sleeve = cap[2][1]
    overlap = cap[2][0] - cap[3][0]
    stack = barrel[3][0] - barrel[5][0]
    check(isclose(stack, 106) and stack - 2 * ERROR >= 2 * 50.5 + 4 + 0.1, "AA stack or contacts too long")
    check(bore - ERROR - CHORD >= 14.5 / 2 + 0.1, "Insufficient AA bore")
    check(0 < overlap + 2 * ERROR <= barrel[3][0] - barrel[2][0] - 2 * ERROR, "Cap would reach the barrel taper")
    check(sleeve - stem - loss >= 0.1 - EPS, "Insufficient radial clearance")
    wall = min(stem - bore, cap[1][1] - sleeve, barrel[5][0], cap[3][0])
    check(wall - loss >= 1.6, "Insufficient wall thickness")


def reopen(path):
    try:
        import lib3mf
    except (ImportError, OSError) as error:
        print(f"Skipped lib3mf reopen (optional library unavailable, {error}).")
        return
    model = lib3mf.get_wrapper().CreateModel()
    reader = model.QueryReader("3mf")
    reader.SetStrictModeActive(True)
    reader.ReadFromFile(str(path))
    check(model.GetUnit() == lib3mf.ModelUnit.MilliMeter and model.GetBuildItems().Count() == 2,
          "lib3mf unit or build count")
    meshes = model.GetMeshObjects()
    check(meshes.Count() == 2, "lib3mf mesh count")
    while meshes.MoveNext():
        mesh = meshes.GetCurrent()
        check(mesh.IsValid() and mesh.IsManifoldAndOriented(), f"lib3mf rejected {mesh.GetName()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("gap_um", type=int, nargs="?", default=400)
    args = parser.parse_args()
    check(350 <= args.gap_um <= 600 and args.gap_um % 50 == 0, "Expected a radial gap of 350 to 600 micrometers")
    inside = 10.2 + args.gap_um / 1000
    barrel = [(0, 12.4), (9, 12.4), (12, 10.2), (108.4, 10.2),
              (108.4, 7.8), (2.4, 7.8), (2.4, 4), (0, 4)]
    cap = [(0, 12.8), (14.4, 12.8), (14.4, inside), (2.4, inside), (2.4, 2), (0, 2)]
    profiles = {"Barrel": barrel, "Cap": cap}
    boxes = [mesh_geometry(name, mesh, offset, profiles.pop(name))
             for name, mesh, offset in package(args.file)]
    check(any(b < c or d < a for (a, b), (c, d) in zip(*boxes)), "Overlapping print placements")
    fit(barrel, cap)
    reopen(args.file)
    print(f"Passed flashlight 3MF meshes, print placement and fit at {args.gap_um} micrometers.")


if __name__ == "__main__":
    main()
