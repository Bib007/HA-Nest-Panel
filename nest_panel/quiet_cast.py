"""Temporarily lower volume around an opted-in cast without muting."""
from math import isfinite

LOW_VOLUME = 0.05
QUIET_SECONDS = 4
IO_FAILURES = (OSError, RuntimeError, ValueError)

def volume_snapshot(ha, entity):
    state = ha("states/" + entity)
    if not isinstance(state, dict) or not isinstance(state.get("attributes"), dict):
        return None
    attrs = state["attributes"]
    volume, muted = attrs.get("volume_level"), attrs.get("is_volume_muted")
    if type(volume) not in (int, float) or not 0 <= volume <= 1 or not isfinite(volume) or type(muted) is not bool:
        return None
    return state.get("state"), volume, attrs.get("app_name"), muted

def quiet_cast(ha, entity, cast, wait, confirmed):
    """Report unconfirmed dimming separately from an unconfirmed restoration."""
    def read():
        try:
            return volume_snapshot(ha, entity)
        except IO_FAILURES:
            return None

    def set_volume(level):
        ha("services/media_player/volume_set", {"entity_id":entity, "volume_level":level})

    before = read()
    if not before:
        cast()
        return "not-dimmed"
    # Google Cast reports its powered, waiting screen as off when no receiver is running.
    if before[0] not in ("idle", "off"):
        raise ValueError("Cast screen became busy")
    if before[3] or before[1] <= LOW_VOLUME:
        cast()
        return "unchanged"

    def near(row, level):
        return row and not row[3] and abs(row[1] - level) <= 0.005

    dimmed, restored, changed = False, False, False
    try:
        try:
            set_volume(LOW_VOLUME)
        except IO_FAILURES:
            pass  # The device may still have received the volume command.
        for delay in (0.20, 0.30, 0.45, 0.60, 0.75):
            wait(delay)
            current = read()
            if current is None:
                break
            if current[0] not in ("idle", "off"):
                raise ValueError("Cast screen became busy")
            if near(current, LOW_VOLUME):
                dimmed = True
                break
            if current[3] or abs(current[1]-before[1]) > 0.005:
                break  # Do not keep adjusting if someone changes the volume.
        cast()
        wait(QUIET_SECONDS)
    finally:
        try:
            after = read()
            if near(after, LOW_VOLUME):
                if after[0] in ("idle", "off") or after[2] == "DashCast" or confirmed():
                    set_volume(before[1])
                    for delay in (0.20, 0.35, 0.55):
                        wait(delay)
                        current = read()
                        if near(current,before[1]):
                            restored = True
                            break
                        if current and not near(current,LOW_VOLUME):
                            changed = True
                            break
            elif after and (after[3] or not near(after,before[1])):
                changed = True
            elif dimmed and near(after,before[1]):
                restored = True
        except IO_FAILURES:
            pass
    if changed:
        return "volume-changed"
    if not dimmed:
        return "unconfirmed" if after is None or near(after, LOW_VOLUME) and not restored else "not-dimmed"
    return "restored" if restored else "unconfirmed"
