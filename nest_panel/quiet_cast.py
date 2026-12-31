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
    volume = attrs.get("volume_level")
    if (type(volume) not in (int, float) or not 0 <= volume <= 1 or not isfinite(volume)
            or attrs.get("is_volume_muted") is not False):
        return None
    return state.get("state"), volume, attrs.get("app_name")

def quiet_cast(ha, entity, cast, wait, confirmed):
    """Treat unsupported volume as optional; never swallow the actual cast error."""
    try:
        before = volume_snapshot(ha, entity)
    except IO_FAILURES:
        before = None
    if not before or before[0] != "idle" or before[1] <= LOW_VOLUME:
        cast()
        return "unchanged"

    def set_volume(level):
        ha("services/media_player/volume_set", {"entity_id":entity, "volume_level":level})

    result = "unconfirmed"
    try:
        try:
            set_volume(LOW_VOLUME)
            wait(0.35)
        except IO_FAILURES:
            pass  # The device may still have received the volume command.
        cast()
        wait(QUIET_SECONDS)
    finally:
        try:
            after = volume_snapshot(ha, entity)
            if after and abs(after[1] - LOW_VOLUME) <= 0.005:
                if after[0] in ("idle", "off") or after[2] == "DashCast" or confirmed():
                    set_volume(before[1])
                    wait(0.35)
                    current = volume_snapshot(ha, entity)
                    if current and abs(current[1]-before[1]) <= 0.005:
                        result = "restored"
            elif after:
                # The user or device changed volume; leave the new value alone.
                result = "unchanged"
        except IO_FAILURES:
            pass
    return result
