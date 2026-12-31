"""Opt-in recovery for a confirmed, app-owned Cast session."""
import re
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

STALE_AFTER = 75

@dataclass(frozen=True)
class QuietHours:
    start: str
    end: str
    zone: ZoneInfo

    @classmethod
    def parse(cls, raw):
        if not isinstance(raw, dict) or raw.keys() != {"start", "end", "zone"}:
            raise ValueError("Invalid quiet hours")
        start, end, zone = (raw[key] for key in ("start", "end", "zone"))
        if any(not isinstance(value, str) or not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", value)
               for value in (start, end)) or start == end:
            raise ValueError("Invalid quiet interval")
        if not isinstance(zone, str) or not re.fullmatch(r"[A-Za-z0-9_+/-]{1,80}", zone):
            raise ValueError("Invalid time zone")
        try:
            return cls(start, end, ZoneInfo(zone))
        except (ValueError, ZoneInfoNotFoundError) as error:
            raise ValueError("Invalid time zone") from error

    def includes(self, now):
        local = now.astimezone(self.zone).strftime("%H:%M")
        return (self.start <= local < self.end if self.start < self.end
                else local >= self.start or local < self.end)

@dataclass
class Watch:
    panel: str
    device: str
    attempt: str
    address: str
    force: bool
    quiet: QuietHours
    recovered_after: float | None = None
    quiet_sound: bool = False
    replace_stalled: bool = False
    outcome: str = "waiting"

    def report(self, last_seen, monotonic_now, now):
        if last_seen is None:
            return "waiting-for-first-display"
        if monotonic_now - last_seen < STALE_AFTER:
            return "active"
        if self.quiet.includes(now):
            return "quiet"
        if self.outcome == "retrying" and self.recovered_after is not None and monotonic_now - self.recovered_after >= 40:
            return "retry-failed"
        return self.outcome

    def can_recast(self, last_seen, monotonic_now, now):
        return (last_seen is not None and monotonic_now - last_seen >= STALE_AFTER
                and (self.recovered_after is None or last_seen > self.recovered_after)
                and not self.quiet.includes(now))

def button_stamp(row):
    raw = row.get("state") if isinstance(row, dict) else None
    if not isinstance(raw, str):
        return None
    try:
        stamp = datetime.fromisoformat(raw)
    except ValueError:
        return None
    return stamp if stamp.tzinfo is not None else None


@dataclass
class RestartButton:
    panel: str
    attempt: str
    entity: str
    address: str
    force: bool
    quiet_sound: bool
    quiet: QuietHours | None
    stamp: datetime | None

    def consume(self, stamp):
        if stamp is None or self.stamp is not None and stamp <= self.stamp:
            return False
        self.stamp = stamp
        return True
