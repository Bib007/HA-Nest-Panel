"""Validation for reusable panels, deliberately separate from the legacy selection."""
import re

PANEL_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,31}")
SECTIONS = ("Hjem", "Lys", "Klima", "Energi", "Musik", "Mere")
THEMES = ("warm", "night")
MAX_PANELS = 8
MAX_TILES = 24

def clean_text(value, maximum, *, empty=False):
    if not isinstance(value, str):
        raise ValueError("Invalid text")
    value = value.strip()
    if (not empty and not value) or len(value) > maximum or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise ValueError("Invalid text")
    return value

def clean_panels(raw, entity_pattern):
    if not isinstance(raw, list) or len(raw) > MAX_PANELS:
        raise ValueError("Invalid profiles")
    panels, ids = [], set()
    for profile in raw:
        if not isinstance(profile, dict) or profile.keys() != {"id", "name", "theme", "tiles"}:
            raise ValueError("Invalid profile")
        slug, theme, tiles = (profile[k] for k in ("id", "theme", "tiles"))
        if (not isinstance(slug, str) or not PANEL_ID.fullmatch(slug) or slug in ids
                or theme not in THEMES or not isinstance(tiles, list) or len(tiles) > MAX_TILES):
            raise ValueError("Invalid profile")
        ids.add(slug)
        seen = set()
        result = []
        for tile in tiles:
            if not isinstance(tile, dict) or tile.keys() != {"entity_id", "label", "section"}:
                raise ValueError("Invalid tile")
            entity, section = tile["entity_id"], tile["section"]
            if (not isinstance(entity, str) or not entity_pattern.fullmatch(entity)
                    or section not in SECTIONS or (entity, section) in seen):
                raise ValueError("Invalid tile")
            seen.add((entity, section))
            result.append({"entity_id": entity, "section": section, "label": clean_text(tile["label"], 48, empty=True)})
        panels.append({"id": slug, "name": clean_text(profile["name"], 40), "theme": theme, "tiles": result})
    return panels

def display_payload(profile, current, label):
    tiles = []
    for tile in profile["tiles"]:
        row = current.get(tile["entity_id"], {})
        attrs = row.get("attributes") or {}
        tiles.append({
            "label": tile["label"] or label(row, tile["entity_id"]),
            "section": tile["section"],
            "value": str(row.get("state", "unavailable"))[:96],
            "unit": str(attrs.get("unit_of_measurement") or "")[:24],
        })
    # Wire data contains no entity IDs, internal URLs, tokens or control grants.
    return {"version": 1, "name": profile["name"], "theme": profile["theme"], "tiles": tiles}
